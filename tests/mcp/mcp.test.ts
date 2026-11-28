import assert from "node:assert/strict";
import test from "node:test";
import { DELETE, GET, OPTIONS, POST } from "../../src/app/api/mcp/route";
import { buildMindmapLink, leadingTimestampSeconds, MindmapInputError, youTubeVideoId } from "../../src/lib/mindmapLink";
import { decodeSharedDocument, readShareCodeFromHash } from "../../src/lib/share";

const ENDPOINT = "https://mmap.example/api/mcp";
const SUMMARY = `# AI 에이전트 영상 요약
- 핵심 개념
  - 도구 호출
  - 메모리
- 사례
  - [03:15] 코드 작성
  - [1:02:03] 리서치
- 한계
  - 비용
  - 신뢰성`;

function rpc(body: unknown, headers: Record<string, string> = {}): Promise<Response> {
  return POST(
    new Request(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

function openLink(url: string) {
  const code = readShareCodeFromHash(new URL(url).hash);
  assert.ok(code, "link carries #m=");
  const decoded = decodeSharedDocument(code);
  assert.ok(decoded.ok, decoded.ok ? "" : decoded.error);
  return decoded;
}

test("initialize negotiates a version and advertises tools without a session id", async () => {
  const response = await rpc({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } },
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("mcp-session-id"), null);
  const body = await response.json();
  assert.equal(body.result.protocolVersion, "2025-06-18");
  assert.ok(body.result.capabilities.tools);
  assert.equal(body.result.serverInfo.name, "mindbranch");

  const older = await (await rpc({ jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "2024-11-05" } })).json();
  assert.equal(older.result.protocolVersion, "2024-11-05");
  const unknown = await (await rpc({ jsonrpc: "2.0", id: 3, method: "initialize", params: { protocolVersion: "1999-01-01" } })).json();
  assert.equal(unknown.result.protocolVersion, "2025-06-18");
});

test("notifications are accepted with 202 and no body", async () => {
  const response = await rpc({ jsonrpc: "2.0", method: "notifications/initialized" });
  assert.equal(response.status, 202);
  assert.equal(await response.text(), "");
});

test("tools/list offers create_mindmap with a short description", async () => {
  const body = await (await rpc({ jsonrpc: "2.0", id: 4, method: "tools/list" })).json();
  assert.equal(body.result.tools.length, 1);
  const [tool] = body.result.tools;
  assert.equal(tool.name, "create_mindmap");
  assert.deepEqual(tool.inputSchema.required, ["outline"]);
  // Some clients (들퍼레) cut tool descriptions at 300 characters.
  assert.ok(tool.description.length <= 300, `description is ${tool.description.length} chars`);
  for (const [name, property] of Object.entries(tool.inputSchema.properties as Record<string, { description: string }>)) {
    assert.ok(property.description.length <= 300, `${name} description is ${property.description.length} chars`);
  }
});

test("tools/call returns a link that opens as the outlined map", async () => {
  const body = await (
    await rpc({
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: {
        name: "create_mindmap",
        arguments: { outline: SUMMARY, source_url: "https://youtu.be/dQw4w9WgXcQ?si=abc" },
      },
    })
  ).json();
  const result = body.result;
  assert.equal(result.isError, false);
  const [firstLine, link] = result.content[0].text.split("\n");
  assert.equal(firstLine, "마인드맵을 만들었어요 (노드 10개)");
  assert.equal(link, result.structuredContent.url);
  assert.ok(link.startsWith("https://mmap.example/#m="));
  assert.equal(result.structuredContent.title, "AI 에이전트 영상 요약");
  assert.equal(result.structuredContent.layout, "bidirectional");

  const decoded = openLink(link);
  assert.ok(decoded.ok);
  assert.equal(decoded.layoutMode, "bidirectional");
  const labels = decoded.document.nodes.map((node) => node.data.label);
  assert.deepEqual(labels, ["AI 에이전트 영상 요약", "핵심 개념", "도구 호출", "메모리", "사례", "[03:15] 코드 작성", "[1:02:03] 리서치", "한계", "비용", "신뢰성"]);
  const byLabel = new Map(decoded.document.nodes.map((node) => [node.data.label, node]));
  assert.equal(byLabel.get("AI 에이전트 영상 요약")?.data.link, "https://youtu.be/dQw4w9WgXcQ?si=abc");
  assert.equal(byLabel.get("[03:15] 코드 작성")?.data.link, "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=195s");
  assert.equal(byLabel.get("[1:02:03] 리서치")?.data.link, "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3723s");
  assert.equal(byLabel.get("비용")?.data.link, undefined);
  // Laid out: branches spread to both sides of the root, nobody stacked on 0,0.
  const xs = decoded.document.nodes.filter((node) => !node.data.isRoot).map((node) => node.position.x);
  assert.ok(xs.some((x) => x > 0) && xs.some((x) => x < 0), "bidirectional layout uses both sides");
});

test("several top-level items get a root named after the title, and layouts apply", () => {
  const map = buildMindmapLink({ outline: "- 장점\n  - 빠름\n- 단점\n  - 비쌈", title: "비교", layout: "right-tree" }, "https://mmap.example");
  const decoded = openLink(map.url);
  assert.ok(decoded.ok);
  assert.equal(map.title, "비교");
  assert.equal(map.layout, "right-tree");
  assert.equal(decoded.layoutMode, "right-tree");
  const root = decoded.document.nodes.find((node) => node.data.isRoot);
  assert.equal(root?.data.label, "비교");
  assert.ok(decoded.document.nodes.filter((node) => !node.data.isRoot).every((node) => node.position.x > (root?.position.x ?? 0)));
});

test("bad input comes back as a tool error, not a protocol error", async () => {
  const cases: Array<[Record<string, unknown>, RegExp]> = [
    [{}, /outline/],
    [{ outline: "   " }, /outline/],
    [{ outline: "# 주제", layout: "spiral" }, /layout/],
    [{ outline: "# 주제", source_url: "javascript:alert(1)" }, /source_url/],
    [{ outline: "x".repeat(20_001) }, /너무 길어요/],
    [{ outline: Array.from({ length: 201 }, (_, i) => `- 항목 ${i}`).join("\n") }, /너무 많아요/],
  ];
  for (const [args, message] of cases) {
    const body = await (await rpc({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "create_mindmap", arguments: args } })).json();
    assert.equal(body.result.isError, true, JSON.stringify(args).slice(0, 60));
    assert.match(body.result.content[0].text, message);
  }
  assert.throws(() => buildMindmapLink({ outline: "# a", title: 3 }, "https://x"), MindmapInputError);
});

test("protocol errors: unknown tool, unknown method, parse error, batches", async () => {
  const unknownTool = await (await rpc({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "nope" } })).json();
  assert.equal(unknownTool.error.code, -32602);
  const unknownMethod = await (await rpc({ jsonrpc: "2.0", id: 8, method: "sampling/createMessage" })).json();
  assert.equal(unknownMethod.error.code, -32601);
  const parse = await rpc("{not json");
  assert.equal(parse.status, 400);
  assert.equal((await parse.json()).error.code, -32700);
  const batch = await (await rpc([{ jsonrpc: "2.0", id: 9, method: "ping" }, { jsonrpc: "2.0", method: "notifications/initialized" }])).json();
  assert.deepEqual(batch, [{ jsonrpc: "2.0", id: 9, result: {} }]);
  const tooBig = await rpc({ jsonrpc: "2.0", id: 10, method: "ping", params: { pad: "x".repeat(300_000) } });
  assert.equal(tooBig.status, 413);
});

test("GET and DELETE are refused; OPTIONS answers CORS preflight", async () => {
  assert.equal(GET().status, 405);
  assert.equal(DELETE().status, 405);
  const preflight = OPTIONS();
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), "*");
});

test("links point at the forwarded public host", async () => {
  const response = await POST(
    new Request("http://internal:3000/api/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-host": "mmap-psi.vercel.app", "x-forwarded-proto": "https" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 11, method: "tools/call", params: { name: "create_mindmap", arguments: { outline: "# 주제\n- 가지" } } }),
    }),
  );
  const body = await response.json();
  assert.ok(body.result.structuredContent.url.startsWith("https://mmap-psi.vercel.app/#m="));
});

test("YouTube ids and timestamps", () => {
  const id = (text: string) => youTubeVideoId(new URL(text));
  assert.equal(id("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10"), "dQw4w9WgXcQ");
  assert.equal(id("https://m.youtube.com/shorts/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(id("https://youtube.com/live/dQw4w9WgXcQ?feature=share"), "dQw4w9WgXcQ");
  assert.equal(id("https://example.com/watch?v=dQw4w9WgXcQ"), undefined);
  assert.equal(leadingTimestampSeconds("[03:15] 코드"), 195);
  assert.equal(leadingTimestampSeconds("(1:02:03) 리서치"), 3723);
  assert.equal(leadingTimestampSeconds("12:40 - 결론"), 760);
  assert.equal(leadingTimestampSeconds("3:15PM 회의"), undefined);
  assert.equal(leadingTimestampSeconds("버전 1:2"), undefined);
  assert.equal(leadingTimestampSeconds("[03:75] 이상한 값"), undefined);
});
