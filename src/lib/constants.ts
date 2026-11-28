import type {
  LayoutMode,
  MindMapNodeStatus,
  MindMapNodeType,
} from "@/types/mindmap";

export const STORAGE_KEY = "mindforge-workspace-v1";

// Layout for newly created maps: branches balanced on both sides of the
// central topic. Existing documents keep their own layoutMode (and fall back
// to "right-tree", the mode their saved positions were computed in).
export const DEFAULT_LAYOUT_MODE = "bidirectional" as const;
export const WORKSPACE_VERSION = 3;

// New nodes start empty so the user can type immediately.
export const DEFAULT_NODE_LABEL = "";
export const DEFAULT_ROOT_LABEL = "중심 주제";

// Visual node styles selectable per workspace.
export type NodeStyle =
  | "card"
  | "soft"
  | "outline"
  | "line"
  | "pill"
  | "sticky"
  | "neon"
  | "compact";

export type NodeStyleOption = {
  id: NodeStyle;
  label: string;
  icon: string; // lucide icon name
};

export const NODE_STYLE_OPTIONS: NodeStyleOption[] = [
  { id: "card", label: "카드", icon: "Square" },
  { id: "soft", label: "둥근", icon: "Circle" },
  { id: "pill", label: "캡슐", icon: "Pill" },
  { id: "compact", label: "컴팩트", icon: "ListTree" },
  { id: "sticky", label: "포스트잇", icon: "StickyNote" },
  { id: "neon", label: "네온", icon: "Zap" },
  { id: "outline", label: "윤곽선", icon: "SquareDashed" },
  { id: "line", label: "라인 (가지선 위 텍스트)", icon: "Minus" },
];

export const DEFAULT_NODE_STYLE: NodeStyle = "card";

// Edge shapes. "taper" draws an organic ribbon: thick at the parent thinning
// toward the child — the classic hand-drawn mind-map look.
export type EdgeStyle = "curved" | "step" | "straight" | "taper";
export type EdgeStyleOption = { id: EdgeStyle; label: string; icon: string };
export const EDGE_STYLE_OPTIONS: EdgeStyleOption[] = [
  { id: "curved", label: "곡선", icon: "Spline" },
  { id: "taper", label: "붓", icon: "Brush" },
  { id: "step", label: "직각", icon: "Network" },
  { id: "straight", label: "직선", icon: "Minus" },
];
export const DEFAULT_EDGE_STYLE: EdgeStyle = "curved";

// Line rendering for stroke-based edges (ignored by the filled taper style).
export type EdgeLine = "solid" | "dashed" | "dotted";
export const EDGE_LINE_OPTIONS: { id: EdgeLine; label: string }[] = [
  { id: "solid", label: "실선" },
  { id: "dashed", label: "파선" },
  { id: "dotted", label: "점선" },
];
export const DEFAULT_EDGE_LINE: EdgeLine = "solid";

export const EDGE_WIDTH_OPTIONS = [
  { id: "thin", label: "얇게", value: 1.5 },
  { id: "normal", label: "보통", value: 2 },
  { id: "thick", label: "굵게", value: 3 },
];
export type EdgeColorMode = "default" | "node";
export const EDGE_COLOR_OPTIONS: { id: EdgeColorMode; label: string }[] = [
  { id: "default", label: "기본" },
  { id: "node", label: "노드색" },
];

// Canvas background pattern.
export type CanvasBg = "dots" | "lines" | "cross" | "none";
export const CANVAS_BG_OPTIONS: { id: CanvasBg; label: string; icon: string }[] =
  [
    { id: "dots", label: "점", icon: "Grip" },
    { id: "lines", label: "격자", icon: "Grid3x3" },
    { id: "cross", label: "십자", icon: "Plus" },
    { id: "none", label: "없음", icon: "Square" },
  ];
export const DEFAULT_CANVAS_BG: CanvasBg = "dots";

// Workspace accent (brand) color presets. The id is written to
// <html data-accent="..."> and globals.css swaps the --brand tokens.
export const ACCENT_OPTIONS: { id: string; label: string; swatch: string }[] = [
  { id: "indigo", label: "인디고", swatch: "#6366f1" },
  { id: "violet", label: "바이올렛", swatch: "#8b5cf6" },
  { id: "blue", label: "블루", swatch: "#3b82f6" },
  { id: "teal", label: "틸", swatch: "#14b8a6" },
  { id: "emerald", label: "에메랄드", swatch: "#10b981" },
  { id: "amber", label: "앰버", swatch: "#f59e0b" },
  { id: "rose", label: "로즈", swatch: "#f43f5e" },
];
export const DEFAULT_ACCENT = "indigo";

// Distinct hues auto-assigned to first-level branches (rainbow mode).
// Subtrees inherit their branch color unless a node sets one explicitly.
export const BRANCH_AUTO_PALETTE = [
  "#6366f1", // indigo
  "#0ea5e9", // sky
  "#10b981", // emerald
  "#f59e0b", // amber
  "#f43f5e", // rose
  "#8b5cf6", // violet
  "#14b8a6", // teal
  "#f97316", // orange
  "#ec4899", // pink
  "#84cc16", // lime
];

// Quick emoji presets for node decoration (context menu picker).
export const EMOJI_PRESETS = [
  "💡", "🎯", "⭐", "🔥", "✅", "❓", "⚠️", "📌",
  "📚", "🚀", "💰", "🧠", "❤️", "🛠️", "📅", "🌱",
];

// Per-level (depth) font sizes for node labels. Index = depth, last entry is
// used for that depth and deeper.
export const LEVEL_FONT_LABELS = ["중심", "1단계", "2단계", "3단계+"];
export const DEFAULT_LEVEL_FONT_SIZES = [18, 15, 14, 13];
export const FONT_SIZE_MIN = 10;
export const FONT_SIZE_MAX = 34;

// Resolve a node's label size from its depth.
export function fontSizeForDepth(sizes: number[], depth: number): number {
  if (!sizes.length) return 14;
  return sizes[Math.min(depth, sizes.length - 1)] ?? 14;
}

// Layout geometry tuned for readable, non-overlapping trees.
export const NODE_WIDTH = 232;
export const NODE_HEIGHT = 76;
export const LAYOUT_GAP_X = 56; // horizontal gap between depth levels (compact)
export const LAYOUT_GAP_Y = 22; // vertical gap between sibling subtrees

// Node type metadata: color, accent and lucide icon name.
export type NodeTypeConfig = {
  label: string;
  color: string; // hex, used as default node color
  accent: string; // tailwind-ish accent name used in UI
  icon: string; // lucide icon identifier (mapped in MindMapNode)
};

export const NODE_TYPE_CONFIG: Record<MindMapNodeType, NodeTypeConfig> = {
  root: { label: "중심", color: "#6366f1", accent: "indigo", icon: "Sparkles" },
  plain: { label: "일반", color: "#64748b", accent: "slate", icon: "Type" },
  idea: { label: "아이디어", color: "#0ea5e9", accent: "sky", icon: "Lightbulb" },
  task: { label: "할 일", color: "#10b981", accent: "emerald", icon: "CheckSquare" },
  note: { label: "노트", color: "#64748b", accent: "slate", icon: "StickyNote" },
  question: { label: "질문", color: "#8b5cf6", accent: "violet", icon: "HelpCircle" },
  warning: { label: "주의", color: "#f59e0b", accent: "amber", icon: "AlertTriangle" },
  link: { label: "링크", color: "#06b6d4", accent: "cyan", icon: "Link2" },
};

export const NODE_TYPES: MindMapNodeType[] = [
  "root",
  "plain",
  "idea",
  "task",
  "note",
  "question",
  "warning",
  "link",
];

export type NodeStatusConfig = {
  label: string;
  color: string;
  dot: string;
};

export const NODE_STATUS_CONFIG: Record<MindMapNodeStatus, NodeStatusConfig> = {
  none: { label: "없음", color: "#94a3b8", dot: "#cbd5e1" },
  todo: { label: "할 일", color: "#64748b", dot: "#94a3b8" },
  doing: { label: "진행중", color: "#2563eb", dot: "#3b82f6" },
  done: { label: "완료", color: "#059669", dot: "#10b981" },
  blocked: { label: "막힘", color: "#dc2626", dot: "#ef4444" },
};

export const NODE_STATUSES: MindMapNodeStatus[] = [
  "none",
  "todo",
  "doing",
  "done",
  "blocked",
];

// A friendly palette for the color picker.
export const NODE_COLOR_PALETTE = [
  "#6366f1",
  "#0ea5e9",
  "#06b6d4",
  "#10b981",
  "#22c55e",
  "#f59e0b",
  "#ef4444",
  "#ec4899",
  "#8b5cf6",
  "#64748b",
];

// ── Theme presets ────────────────────────────────────────────────────────────
// One-tap curated looks: each preset sets EVERY visual field explicitly so a
// preset's appearance never depends on what was applied before it. The user's
// light/dark theme preference is deliberately never touched.
export type ThemePreset = {
  id: string;
  label: string;
  description: string;
  swatch: [string, string]; // tiny preview gradient in the picker
  settings: {
    nodeStyle: NodeStyle;
    edgeStyle: EdgeStyle;
    edgeWidth: number;
    edgeColorMode: EdgeColorMode;
    edgeLine: EdgeLine;
    edgeAnimated: boolean;
    rainbowBranches: boolean;
    nodeTint: boolean;
    canvasBg: CanvasBg;
  };
};

export const THEME_PRESETS: ThemePreset[] = [
  {
    // Id kept as "classic" so existing references keep working.
    id: "classic",
    label: "부잔",
    description: "토니 부잔식 — 가지 위에 단어, 굵게 시작해 가늘어지는 곡선 가지",
    swatch: ["#f59e0b", "#10b981"],
    settings: {
      nodeStyle: "line",
      edgeStyle: "taper",
      edgeWidth: 2,
      edgeColorMode: "node",
      edgeLine: "solid",
      edgeAnimated: false,
      rainbowBranches: true,
      nodeTint: false,
      canvasBg: "none",
    },
  },
  {
    id: "compact",
    label: "컴팩트",
    description: "한 줄 노드 + 가는 가지 — 큰 맵도 한눈에",
    swatch: ["#818cf8", "#5eead4"],
    settings: {
      nodeStyle: "compact",
      edgeStyle: "curved",
      edgeWidth: 1.5,
      edgeColorMode: "node",
      edgeLine: "solid",
      edgeAnimated: false,
      rainbowBranches: true,
      nodeTint: false,
      canvasBg: "none",
    },
  },
  {
    id: "minimal",
    label: "미니멀",
    description: "여백 + 얇은 곡선 — 모노크롬",
    swatch: ["#94a3b8", "#e2e8f0"],
    settings: {
      nodeStyle: "card",
      edgeStyle: "curved",
      edgeWidth: 1.5,
      edgeColorMode: "default",
      edgeLine: "solid",
      edgeAnimated: false,
      rainbowBranches: false,
      nodeTint: false,
      canvasBg: "none",
    },
  },
  {
    id: "vivid",
    label: "비비드",
    description: "굵은 컬러 가지 + 색 채움",
    swatch: ["#6366f1", "#ec4899"],
    settings: {
      nodeStyle: "soft",
      edgeStyle: "curved",
      edgeWidth: 3,
      edgeColorMode: "node",
      edgeLine: "solid",
      edgeAnimated: false,
      rainbowBranches: true,
      nodeTint: true,
      canvasBg: "dots",
    },
  },
  {
    id: "sticky",
    label: "포스트잇",
    description: "메모지 노드 + 직각 가지",
    swatch: ["#fbbf24", "#a3e635"],
    settings: {
      nodeStyle: "sticky",
      edgeStyle: "step",
      edgeWidth: 2,
      edgeColorMode: "default",
      edgeLine: "solid",
      edgeAnimated: false,
      rainbowBranches: true,
      // sticky's paper fill is intrinsic to the style — tint stays off.
      nodeTint: false,
      canvasBg: "cross",
    },
  },
  {
    id: "neon",
    label: "네온",
    description: "발광 노드 + 흐르는 가지 (다크 추천)",
    swatch: ["#22d3ee", "#a855f7"],
    settings: {
      nodeStyle: "neon",
      edgeStyle: "curved",
      edgeWidth: 2,
      edgeColorMode: "node",
      edgeLine: "solid",
      edgeAnimated: true,
      rainbowBranches: true,
      nodeTint: false,
      canvasBg: "none",
    },
  },
  {
    id: "pro",
    label: "프로",
    description: "윤곽선 + 직각 — 다이어그램 느낌",
    swatch: ["#475569", "#0ea5e9"],
    settings: {
      nodeStyle: "outline",
      edgeStyle: "step",
      edgeWidth: 2,
      edgeColorMode: "default",
      edgeLine: "solid",
      edgeAnimated: false,
      rainbowBranches: false,
      nodeTint: false,
      canvasBg: "lines",
    },
  },
];

export type LayoutOption = {
  id: LayoutMode;
  label: string;
  description: string;
  icon: string;
};

// Selectable app fonts (id maps to a CSS variable defined in globals.css).
export type FontOption = {
  id: string;
  label: string;
  family: string; // value applied to font-family
};

export const FONT_OPTIONS: FontOption[] = [
  { id: "inter", label: "Pretendard", family: "var(--font-inter)" },
  { id: "noto", label: "본고딕", family: "var(--font-noto)" },
  { id: "myeongjo", label: "명조체", family: "var(--font-myeongjo)" },
  { id: "jua", label: "둥근체 (Jua)", family: "var(--font-jua)" },
  { id: "gaegu", label: "손글씨", family: "var(--font-gaegu)" },
  { id: "mono", label: "고정폭", family: "var(--font-mono)" },
];

export const DEFAULT_FONT = "inter";

export function fontFamilyFor(id: string): string {
  return (FONT_OPTIONS.find((f) => f.id === id) ?? FONT_OPTIONS[0]).family;
}

export const LAYOUT_OPTIONS: LayoutOption[] = [
  {
    id: "right-tree",
    label: "오른쪽 트리",
    description: "루트에서 오른쪽으로 펼치는 기본 트리",
    icon: "ListTree",
  },
  {
    id: "bidirectional",
    label: "양방향 트리",
    description: "좌우로 균형 있게 펼치는 트리",
    icon: "LayoutBidirectional",
  },
  {
    id: "vertical",
    label: "조직도",
    description: "위에서 아래로 내려가는 수직 트리",
    icon: "Network",
  },
  {
    id: "radial",
    label: "방사형",
    description: "루트를 중심으로 원형 배치",
    icon: "Sun",
  },
];
