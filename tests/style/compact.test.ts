import assert from "node:assert/strict";
import test from "node:test";
import { COMPACT_LEVEL_GAP, COMPACT_NODE_GAP, chosenNodeColor, compactNodeColor, compactLabelSize } from "../../src/lib/compactStyle";
import { NODE_STYLE_OPTIONS, NODE_TYPE_CONFIG, THEME_PRESETS } from "../../src/lib/constants";
import { solveLayout } from "../../src/lib/layout-engine";
import { adaptInput, applyPositionPatch } from "../../src/lib/layout-engine/adapter";
import { decodeSharedDocument, encodeSharedDocument } from "../../src/lib/share";
import type { MindMapDocument, MindMapNode } from "../../src/types/mindmap";

// A root with three one-line children, measured as small compact pills.
function smallTree(): MindMapNode[] {
  const node = (id: string, parentId?: string): MindMapNode => ({
    id,
    type: "mindmap",
    position: { x: 0, y: 0 },
    measured: { width: id === "r" ? 120 : 90, height: 28 },
    data: { label: id, type: parentId ? "plain" : "root", isRoot: !parentId, ...(parentId ? { parentId } : {}) },
  });
  return [node("r"), node("a", "r"), node("b", "r"), node("c", "r")];
}

test("compact is a selectable node style with a preset", () => {
  assert.ok(NODE_STYLE_OPTIONS.some((option) => option.id === "compact"));
  const preset = THEME_PRESETS.find((p) => p.id === "compact");
  assert.equal(preset?.settings.nodeStyle, "compact");
  assert.equal(preset?.settings.rainbowBranches, true);
});

test("the compact style packs the layout tighter", () => {
  const roomy = adaptInput(smallTree(), { mode: "right-tree", nodeStyle: "card" });
  const compact = adaptInput(smallTree(), { mode: "right-tree", nodeStyle: "compact" });
  assert.equal(roomy.options.nodeGap, 28);
  assert.equal(roomy.options.levelGap, 56);
  assert.equal(compact.options.nodeGap, COMPACT_NODE_GAP);
  assert.equal(compact.options.levelGap, COMPACT_LEVEL_GAP);

  const laid = applyPositionPatch(smallTree(), solveLayout(compact));
  const byId = new Map(laid.map((n) => [n.id, n.position]));
  const ys = ["a", "b", "c"].map((id) => byId.get(id)!.y).sort((p, q) => p - q);
  // Siblings sit one pill height plus the compact gap apart.
  assert.equal(ys[1] - ys[0], 28 + COMPACT_NODE_GAP);
  assert.equal(ys[2] - ys[1], 28 + COMPACT_NODE_GAP);
  // Children start one root width plus the compact level gap to the right.
  for (const id of ["a", "b", "c"]) assert.equal(byId.get(id)!.x - byId.get("r")!.x, 120 + COMPACT_LEVEL_GAP);
});

test("a stored type colour is not a choice; a picked colour is", () => {
  const plainDefault = NODE_TYPE_CONFIG.plain.color;
  assert.equal(chosenNodeColor({ type: "plain", color: plainDefault }), undefined);
  assert.equal(chosenNodeColor({ type: "plain", color: plainDefault.toUpperCase() }), undefined);
  assert.equal(chosenNodeColor({ type: "plain", color: "#ff0000" }), "#ff0000");
  assert.equal(chosenNodeColor({ type: "plain" }), undefined);

  // Template/outline nodes carry the type default → they take the branch hue.
  assert.equal(compactNodeColor({ type: "plain", color: plainDefault }, "#0ea5e9"), "#0ea5e9");
  // A colour the user picked wins over the branch.
  assert.equal(compactNodeColor({ type: "plain", color: "#ff0000" }, "#0ea5e9"), "#ff0000");
  // Without rainbow branches, fall back to the type colour.
  assert.equal(compactNodeColor({ type: "idea" }, undefined), NODE_TYPE_CONFIG.idea.color);
  // The centre keeps its own colour even if a branch hue is passed.
  assert.equal(compactNodeColor({ type: "root", isRoot: true }, "#0ea5e9"), NODE_TYPE_CONFIG.root.color);
});

test("compact labels sit one notch below the level sizes", () => {
  assert.equal(compactLabelSize(18, 0), 16);
  assert.equal(compactLabelSize(15, 1), 14);
  assert.equal(compactLabelSize(10, 3), 10);
});

test("share links keep the old style indexes and carry compact", () => {
  const nodes = smallTree().map((n, i) => ({
    ...n,
    data: { ...n.data, style: (["card", "neon", "compact", "line"] as const)[i] },
  }));
  const doc: MindMapDocument = { id: "d", title: "t", nodes, edges: [], layoutMode: "right-tree", createdAt: "", updatedAt: "" };
  const decoded = decodeSharedDocument(encodeSharedDocument(doc));
  assert.ok(decoded.ok);
  assert.deepEqual(
    decoded.document.nodes.map((n) => n.data.style),
    ["card", "neon", "compact", "line"],
  );
});
