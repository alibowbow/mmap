// ── MCP server: "make this a mind map" for assistants ───────────────────────
// Model Context Protocol over Streamable HTTP, stateless and without sign-in:
// every POST carries one JSON-RPC message (or an older-style batch) and gets a
// JSON answer. The one tool turns a Markdown outline into a MindBranch share
// link (src/lib/mindmapLink.ts). Nothing is stored, so there is no session id
// and nothing to authorize; the map lives only inside the returned link.
import { buildMindmapLink, MAX_MINDMAP_NODES, MindmapInputError, MINDMAP_LAYOUTS } from "@/lib/mindmapLink";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const SUPPORTED_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const LATEST_VERSION = SUPPORTED_VERSIONS[0];
const MAX_BODY_BYTES = 256 * 1024;
const SERVER_INFO = { name: "mindbranch", title: "MindBranch 마인드맵", version: "1.0.0" };
const INSTRUCTIONS =
  "MindBranch turns an outline into a mind map. When the user asks to organize, summarize or draw something as a mind map " +
  "(마인드맵으로 정리/요약/그려줘), write a Markdown outline and call create_mindmap, then give the user the returned link to open it.";

// Kept under 300 characters: some clients cut longer tool descriptions.
const CREATE_MINDMAP_TOOL = {
  name: "create_mindmap",
  title: "마인드맵 만들기",
  description:
    "Turn an outline into a MindBranch mind map and return a link that opens it. Use whenever the user asks to organize, " +
    "summarize or show something as a mind map (마인드맵으로 정리/요약). Write labels in the user's language and give them the link.",
  inputSchema: {
    type: "object",
    properties: {
      outline: {
        type: "string",
        description:
          'Markdown outline. First line "# Central topic", main branches "- Branch", two more spaces per level ("  - Detail"). ' +
          `Short labels, 3-7 main branches, up to 3 levels, at most ${MAX_MINDMAP_NODES} lines. ` +
          'For a video, start labels with its timestamp: "- [03:15] Point".',
      },
      title: { type: "string", description: "Document title. Defaults to the central topic." },
      source_url: {
        type: "string",
        description: "Source page or video address. Linked on the central topic; for YouTube, [mm:ss] labels link to that moment.",
      },
      layout: {
        type: "string",
        enum: [...MINDMAP_LAYOUTS],
        description: "Branch arrangement. Default bidirectional (branches on both sides).",
      },
    },
    required: ["outline"],
    additionalProperties: false,
  },
  outputSchema: {
    type: "object",
    properties: {
      url: { type: "string" },
      title: { type: "string" },
      nodeCount: { type: "integer" },
      layout: { type: "string" },
    },
    required: ["url", "title", "nodeCount", "layout"],
  },
  annotations: { title: "마인드맵 만들기", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
};

type JsonRpcId = string | number | null;
type JsonRpcMessage = { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown };
type JsonRpcResponse =
  | { jsonrpc: "2.0"; id: JsonRpcId; result: unknown }
  | { jsonrpc: "2.0"; id: JsonRpcId; error: { code: number; message: string } };

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Authorization, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, MCP-Protocol-Version",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function rpcError(id: JsonRpcId, code: number, message: string): JsonRpcResponse {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validId(value: unknown): value is string | number {
  return typeof value === "string" || (typeof value === "number" && Number.isFinite(value));
}

// The site's own address, so a link made by a preview deployment opens there.
function publicOrigin(request: Request): string {
  const configured = process.env.MINDBRANCH_PUBLIC_URL?.trim();
  if (configured) return configured;
  const url = new URL(request.url);
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (forwardedHost) return `${forwardedProto === "http" ? "http" : "https"}://${forwardedHost}`;
  return url.origin;
}

function callTool(params: unknown, origin: string): unknown {
  const args = isRecord(params) && isRecord(params.arguments) ? params.arguments : {};
  try {
    const map = buildMindmapLink(args, origin);
    return {
      content: [{ type: "text", text: `마인드맵을 만들었어요 (노드 ${map.nodeCount}개)\n${map.url}` }],
      structuredContent: map,
      isError: false,
    };
  } catch (error) {
    if (error instanceof MindmapInputError) {
      return { content: [{ type: "text", text: error.message }], isError: true };
    }
    console.error("[mcp] create_mindmap failed", error);
    return { content: [{ type: "text", text: "마인드맵을 만들지 못했어요. 개요를 조금 줄여 다시 시도해 주세요." }], isError: true };
  }
}

// One JSON-RPC message → its response, or null for a notification / response.
function handle(message: unknown, origin: string): JsonRpcResponse | null {
  if (!isRecord(message) || message.jsonrpc !== "2.0") return rpcError(null, -32600, "Invalid Request");
  const { id, method, params } = message as JsonRpcMessage;
  if (typeof method !== "string") {
    // A response from the client (we never send requests) or garbage.
    return "result" in message || "error" in message ? null : rpcError(validId(id) ? id : null, -32600, "Invalid Request");
  }
  if (id === undefined) return null; // notification: notifications/initialized, cancelled, …
  if (!validId(id)) return rpcError(null, -32600, "Invalid Request");

  switch (method) {
    case "initialize": {
      const requested = isRecord(params) && typeof params.protocolVersion === "string" ? params.protocolVersion : "";
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: SUPPORTED_VERSIONS.includes(requested) ? requested : LATEST_VERSION,
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER_INFO,
          instructions: INSTRUCTIONS,
        },
      };
    }
    case "ping":
      return { jsonrpc: "2.0", id, result: {} };
    case "tools/list":
      return { jsonrpc: "2.0", id, result: { tools: [CREATE_MINDMAP_TOOL] } };
    case "tools/call": {
      const name = isRecord(params) ? params.name : undefined;
      if (name !== CREATE_MINDMAP_TOOL.name) return rpcError(id, -32602, `Unknown tool: ${String(name)}`);
      return { jsonrpc: "2.0", id, result: callTool(params, origin) };
    }
    case "resources/list":
      return { jsonrpc: "2.0", id, result: { resources: [] } };
    case "prompts/list":
      return { jsonrpc: "2.0", id, result: { prompts: [] } };
    default:
      return rpcError(id, -32601, `Method not found: ${method}`);
  }
}

export async function POST(request: Request): Promise<Response> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) return json(rpcError(null, -32600, "Request too large"), 413);
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return json(rpcError(null, -32600, "Request too large"), 413);

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return json(rpcError(null, -32700, "Parse error"), 400);
  }

  const origin = publicOrigin(request);
  if (Array.isArray(body)) {
    if (!body.length) return json(rpcError(null, -32600, "Invalid Request"), 400);
    const responses = body.map((message) => handle(message, origin)).filter((r): r is JsonRpcResponse => r !== null);
    return responses.length ? json(responses) : new Response(null, { status: 202, headers: CORS_HEADERS });
  }
  const response = handle(body, origin);
  return response ? json(response) : new Response(null, { status: 202, headers: CORS_HEADERS });
}

// Stateless: no server-initiated stream to open and no session to end.
export function GET(): Response {
  return new Response("This MCP endpoint accepts JSON-RPC over POST.", {
    status: 405,
    headers: { ...CORS_HEADERS, Allow: "POST, OPTIONS", "Content-Type": "text/plain; charset=utf-8" },
  });
}

export function DELETE(): Response {
  return new Response(null, { status: 405, headers: { ...CORS_HEADERS, Allow: "POST, OPTIONS" } });
}

export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
