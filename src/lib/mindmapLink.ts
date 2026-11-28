// ── Outline → share link, for callers outside the browser ───────────────────
// The MCP endpoint (src/app/api/mcp/route.ts) lets an assistant turn a summary
// into a mind map. Nothing is stored: the outline goes through the same parser
// the editor uses for pasted outlines, the result is encoded with the regular
// share codec, and the caller gets a `#m=` link. Opening it adds a copy to that
// browser's workspace, exactly like any other share link.

import { runLayout } from "@/lib/layout";
import { parseOutlineToTree } from "@/lib/outlineImport";
import { decodeSharedDocument, encodeSharedDocument, SHARE_HASH_KEY } from "@/lib/share";
import { buildEdgesFromNodes } from "@/lib/tree";
import type { LayoutMode, MindMapDocument, MindMapNode } from "@/types/mindmap";

export const MINDMAP_LAYOUTS = ["bidirectional", "right-tree", "radial", "vertical"] as const satisfies readonly LayoutMode[];
export const MAX_OUTLINE_CHARS = 20_000;
// parseOutlineToTree stops laying out past 200 nodes, so stay at or under it.
export const MAX_MINDMAP_NODES = 200;
const MAX_LABEL_CHARS = 120;
const MAX_TITLE_CHARS = 120;
const MAX_URL_CHARS = 2_000;

export class MindmapInputError extends Error {}

export type MindmapLinkInput = {
  outline?: unknown;
  title?: unknown;
  source_url?: unknown;
  layout?: unknown;
};

export type MindmapLink = {
  url: string;
  title: string;
  nodeCount: number;
  layout: LayoutMode;
};

function clip(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : text;
}

function optionalString(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw new MindmapInputError(`${field}은(는) 문자열이어야 해요.`);
  return value.trim() || undefined;
}

// An http(s) address, or an error: this becomes a clickable node link.
function sourceUrlFrom(value: unknown): URL | undefined {
  const text = optionalString(value, "source_url");
  if (!text) return undefined;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new MindmapInputError("source_url은 http(s) 주소여야 해요.");
  }
  if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password || text.length > MAX_URL_CHARS) {
    throw new MindmapInputError("source_url은 http(s) 주소여야 해요.");
  }
  return url;
}

// The video id of a YouTube watch / short / live / youtu.be address.
export function youTubeVideoId(url: URL): string | undefined {
  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  let id: string | null | undefined;
  if (host === "youtu.be") id = url.pathname.split("/")[1];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (url.pathname === "/watch") id = url.searchParams.get("v");
    else {
      const match = url.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)/);
      id = match?.[1];
    }
  }
  return id && /^[A-Za-z0-9_-]{6,20}$/.test(id) ? id : undefined;
}

// "[03:15] …", "03:15 …", "(1:02:03) …" → seconds; undefined when the label
// doesn't start with a timestamp.
export function leadingTimestampSeconds(label: string): number | undefined {
  const match = label.match(/^\s*[[(]?\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\s*[\])]?(?=\s|$|[-–—:·.,])/);
  if (!match) return undefined;
  const [, hours, minutes, seconds] = match;
  if (Number(seconds) > 59 || (hours !== undefined && Number(minutes) > 59)) return undefined;
  return Number(hours ?? 0) * 3600 + Number(minutes) * 60 + Number(seconds);
}

function layoutFrom(value: unknown): LayoutMode {
  if (value === undefined || value === null || value === "") return "bidirectional";
  if (typeof value === "string" && (MINDMAP_LAYOUTS as readonly string[]).includes(value)) return value as LayoutMode;
  throw new MindmapInputError(`layout은 ${MINDMAP_LAYOUTS.join(", ")} 중 하나여야 해요.`);
}

export function buildMindmapLink(input: MindmapLinkInput, origin: string): MindmapLink {
  if (typeof input.outline !== "string" || !input.outline.trim()) {
    throw new MindmapInputError("outline에 마크다운 개요를 넣어 주세요. 예: \"# 중심 주제\\n- 가지\\n  - 세부\"");
  }
  if (input.outline.length > MAX_OUTLINE_CHARS) {
    throw new MindmapInputError(`outline이 너무 길어요(최대 ${MAX_OUTLINE_CHARS.toLocaleString("ko-KR")}자). 핵심만 남겨 주세요.`);
  }
  const title = optionalString(input.title, "title");
  const source = sourceUrlFrom(input.source_url);
  const layout = layoutFrom(input.layout);

  const tree = parseOutlineToTree(input.outline);
  if (!tree) throw new MindmapInputError("outline에서 항목을 찾지 못했어요. \"- 항목\" 줄을 넣어 주세요.");
  if (tree.nodes.length > MAX_MINDMAP_NODES) {
    throw new MindmapInputError(`항목이 너무 많아요(${tree.nodes.length}개, 최대 ${MAX_MINDMAP_NODES}개). 가지를 줄여 주세요.`);
  }

  const videoId = source ? youTubeVideoId(source) : undefined;
  let nodes: MindMapNode[] = tree.nodes.map((node) => {
    const isRoot = Boolean(node.data.isRoot);
    // A synthetic root ("중심 주제") takes the caller's title when there is one.
    let label = isRoot && title && tree.title === "중심 주제" ? title : node.data.label;
    label = clip(label, MAX_LABEL_CHARS);
    let link: string | undefined;
    if (isRoot && source) link = source.toString();
    else if (videoId) {
      const at = leadingTimestampSeconds(label);
      if (at !== undefined) link = `https://www.youtube.com/watch?v=${videoId}&t=${at}s`;
    }
    return { ...node, data: { ...node.data, label, ...(link ? { link } : {}) } };
  });
  if (layout !== "bidirectional") nodes = runLayout(nodes, layout);

  const docTitle = clip(title ?? nodes.find((node) => node.data.isRoot)?.data.label ?? tree.title, MAX_TITLE_CHARS);
  const now = new Date().toISOString();
  const doc: MindMapDocument = {
    id: "mcp",
    title: docTitle,
    nodes,
    edges: buildEdgesFromNodes(nodes),
    layoutMode: layout,
    createdAt: now,
    updatedAt: now,
  };
  const code = encodeSharedDocument(doc);
  // Same checks the editor runs when the link is opened: never hand out a link
  // that won't open.
  const check = decodeSharedDocument(code);
  if (!check.ok) throw new Error(`share link self-check failed: ${check.error}`);

  return {
    url: `${origin.replace(/\/+$/, "")}/#${SHARE_HASH_KEY}=${code}`,
    title: docTitle,
    nodeCount: nodes.length,
    layout,
  };
}
