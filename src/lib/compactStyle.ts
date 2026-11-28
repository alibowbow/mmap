// ── "Compact" node style ────────────────────────────────────────────────────
// One-line pills that hug their text, tinted by branch and fading with depth,
// packed into tight depth-aligned columns. Light enough to read a large map at
// a glance; the detail (type, tags, description) stays one click away in the
// inspector.

import { NODE_TYPE_CONFIG } from "@/lib/constants";
import type { MindMapNodeData } from "@/types/mindmap";

// Layout spacing used instead of the roomy defaults (nodeGap 28, levelGap 56).
// levelGap leaves room for the collapse dot that sits on each parent's edge.
export const COMPACT_NODE_GAP = 10;
export const COMPACT_LEVEL_GAP = 44;

// Templates and outline import write every node's type colour into
// `data.color`. Only a colour that differs from that default is a real choice;
// the rest should take the branch colour like an uncoloured node.
export function chosenNodeColor(data: Pick<MindMapNodeData, "color" | "type">): string | undefined {
  if (!data.color) return undefined;
  const typeDefault = NODE_TYPE_CONFIG[data.type]?.color;
  return typeDefault && data.color.toLowerCase() === typeDefault.toLowerCase() ? undefined : data.color;
}

export function compactNodeColor(
  data: Pick<MindMapNodeData, "color" | "type" | "isRoot">,
  branchColor: string | undefined,
): string {
  const isRoot = data.isRoot || data.type === "root";
  return (
    chosenNodeColor(data) ??
    (isRoot ? undefined : branchColor) ??
    NODE_TYPE_CONFIG[isRoot ? "root" : data.type]?.color ??
    NODE_TYPE_CONFIG.plain.color
  );
}

// Tint strength by depth: the centre and main branches carry the colour,
// deeper levels fade so the eye follows the structure, not every box.
export function compactTintAlpha(depth: number): number {
  return depth <= 0 ? 0.2 : depth === 1 ? 0.17 : depth === 2 ? 0.11 : 0.075;
}

// One notch below the level sizes the user picked: the style is about density.
export function compactLabelSize(levelSize: number, depth: number): number {
  return Math.max(10, levelSize - (depth <= 0 ? 2 : 1));
}
