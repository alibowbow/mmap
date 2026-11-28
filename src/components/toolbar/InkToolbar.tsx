"use client";
import {
  Eraser,
  Lasso,
  Spline,
  Hand,
  MousePointer2,
  PenLine,
  Scan,
  ZoomIn,
  ZoomOut,
  Undo2,
  Redo2,
  SlidersHorizontal,
  Trash2,
  Move,
  RotateCcw,
  RotateCw,
  Layers,
  ArrowDownToLine,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { useMindMapStore } from "@/store/mindMapStore";
import { cn } from "@/lib/cn";
import { AnalogMark } from "@/components/canvas/AnalogMark";
import {
  BRUSHES,
  BRUSH_NAMES,
  BRUSH_WIDTH,
  PALETTES,
  STAMPS,
  DEFAULT_PAPER,
  inkItems,
  isStroke,
  identityTransform,
  itemBounds,
  itemCenter,
} from "@/lib/ink";
import { branchStudyDocument } from "@/lib/branchExamples";
import { editingStudioDocument } from "@/lib/analogEditingExamples";
import { studioDocument } from "@/lib/studioExamples";
import { exportDocumentJson } from "@/lib/export";
import { brushPaintSettings, MARKER_PALETTE } from "@/lib/inkToolSettings";
import type { AnalogBrush, InkTool } from "@/types/mindmap";
const modes: { id: InkTool; label: string; icon: typeof Hand }[] = [
  { id: "node", label: "노드", icon: MousePointer2 },
  { id: "pen", label: "그리기", icon: PenLine },
  { id: "select", label: "선택", icon: Move },
  { id: "lasso", label: "올가미", icon: Lasso },
  { id: "eraser", label: "지우개", icon: Eraser },
  { id: "pan", label: "이동", icon: Hand },
];
// Folded toolbar on a narrow canvas: six 44px buttons is all a 320px phone fits.
const compactModes: InkTool[] = ["node", "pen", "eraser", "pan"];
// Canvas width at which brushes|modes and options|actions sit side by side.
const ROOMY_CANVAS_WIDTH = 700;
const COLLAPSED_KEY = "mindbranch-ink-toolbar-collapsed";
const brushLabels = {
  pencil: "연필",
  pen: "펜",
  marker: "마커",
  highlighter: "형광펜",
  brush: "붓",
  branch: "가지",
};
const inkPalette = [
  "#0f172a",
  "#2563eb",
  "#16a34a",
  "#dc2626",
  "#9333ea",
  "#d39b27",
] as const;
const shapeNames = {
  circle: "원",
  box: "상자",
  arrow: "화살표",
  star: "별",
  leaf: "잎",
  bulb: "전구",
  heart: "하트",
  book: "책",
  sun: "해",
  cloud: "구름",
};
export function InkToolbar() {
  const tool = useMindMapStore((s) => s.inkTool),
    ink = useMindMapStore((s) => s.ink),
    settings = useMindMapStore((s) => s.inkSettings);
  const busy = useMindMapStore((s) => s.inkGestureActive),
    board = useMindMapStore((s) => s.boardMode),
    selectedId = useMindMapStore((s) => s.selectedInkId),
    selectedIds = useMindMapStore((s) => s.selectedInkIds);
  const items = inkItems(ink);
  const selected = items.find((s) => s.id === selectedId);
  const selectedItems = items.filter((s) => selectedIds.includes(s.id));
  const setTool = useMindMapStore((s) => s.setInkTool),
    setSettings = useMindMapStore((s) => s.setInkSettings);
  const undo = useMindMapStore((s) => s.history.length > 0),
    redo = useMindMapStore((s) => s.future.length > 0);
  const [options, setOptions] = useState(false),
    [clear, setClear] = useState(false),
    [panel, setPanel] = useState("도구"),
    [palette, setPalette] = useState<keyof typeof PALETTES>("정원");
  const doc = useMindMapStore((s) => s.activeDocumentId);
  useEffect(() => {
    setOptions(false);
    setClear(false);
  }, [doc]);
  // Folding is the viewer's own preference, kept across visits.
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(COLLAPSED_KEY) === "1");
    } catch {
      // Storage blocked: start unfolded.
    }
  }, []);
  const toggleCollapsed = () =>
    setCollapsed((was) => {
      try {
        localStorage.setItem(COLLAPSED_KEY, was ? "0" : "1");
      } catch {
        // Storage blocked: the choice lasts for this visit only.
      }
      return !was;
    });
  const drawing = tool !== "node";
  // Lay rows side by side when the canvas (not the window: the sidebar may
  // take part of it) is wide enough, so the toolbar covers less of the map.
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [roomy, setRoomy] = useState(false);
  useEffect(() => {
    const host = toolbarRef.current?.parentElement;
    if (!host) return;
    const update = () => setRoomy(host.clientWidth >= ROOMY_CANVAS_WIDTH);
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(host);
    return () => observer.disconnect();
  }, [drawing]);
  const brush = settings.brush ?? "pen",
    paper = ink.paper ?? { ...DEFAULT_PAPER, kind: "none" as const };
  const btn =
    "flex h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-xl px-2 text-xs font-semibold disabled:opacity-30 hover:bg-surface-sunken";
  const chooseColor = (color: string) =>
    setSettings({
      color,
      recentColors: [
        color,
        ...(settings.recentColors ?? []).filter((c) => c !== color),
      ].slice(0, 8),
    });
  const softBrush = brush === "marker" || brush === "highlighter";
  const chooseBrush = (next: AnalogBrush) => {
    setTool("pen");
    if (brush === next) return;
    setSettings({
      brush: next,
      width: BRUSH_WIDTH[next],
      ...brushPaintSettings(settings, next),
      ...(next === "branch"
        ? { branchStyle: "hand-v1", taper: 0.94, texture: 0.45 }
        : {}),
    });
  };
  const transform = (scale: number, rotate: number) => {
    if (!selectedItems.length) return;
    if (
      selectedItems.some((item) => {
        const nextScale = (item.transform?.scale ?? 1) * scale;
        return nextScale < 0.1 || nextScale > 10;
      })
    )
      return;
    const bounds = selectedItems.map(itemBounds);
    const cx =
      (Math.min(...bounds.map((b) => b.x)) +
        Math.max(...bounds.map((b) => b.x + b.width))) /
      2;
    const cy =
      (Math.min(...bounds.map((b) => b.y)) +
        Math.max(...bounds.map((b) => b.y + b.height))) /
      2;
    const radians = (rotate * Math.PI) / 180,
      cos = Math.cos(radians),
      sin = Math.sin(radians);
    useMindMapStore.getState().replaceInkItems(
      items.map((item) => {
        if (!selectedIds.includes(item.id)) return item;
        const t = item.transform ?? identityTransform(),
          center = itemCenter(item);
        const x = (center.x + t.x - cx) * scale,
          y = (center.y + t.y - cy) * scale;
        return {
          ...item,
          transform: {
            x: cx + x * cos - y * sin - center.x,
            y: cy + x * sin + y * cos - center.y,
            scale: t.scale * scale,
            rotation: t.rotation + rotate,
          },
        };
      }),
    );
  };
  const bringForward = () =>
    useMindMapStore
      .getState()
      .replaceInkItems([
        ...items.filter((item) => !selectedIds.includes(item.id)),
        ...selectedItems,
      ]);
  const modeButton = ({ id, label, icon: Icon }: (typeof modes)[number]) => (
    <button
      key={id}
      aria-label={label + " 모드"}
      aria-pressed={
        tool === id || (id === "pen" && (tool === "stamp" || tool === "label"))
      }
      disabled={busy}
      onClick={() => setTool(id)}
      className={cn(
        btn,
        "flex-col gap-0.5 px-2",
        tool === id
          ? "bg-brand text-brand-contrast hover:!bg-brand hover:bg-brand"
          : "text-ink-soft",
      )}
    >
      <Icon size={17} />
      <span className="text-[10px]">{label}</span>
    </button>
  );
  const modebar = (
    <div
      data-ink-modebar
      role="toolbar"
      aria-label="편집 모드"
      className="flex justify-center gap-0.5 p-1"
    >
      {modes.map(modeButton)}
    </div>
  );
  const undoButton = (
    <button
      className={btn}
      disabled={busy || !undo}
      aria-label="손그림 실행 취소"
      onClick={() => useMindMapStore.getState().undo()}
    >
      <Undo2 size={17} />
    </button>
  );
  // In a row when there's room; on a narrow unfolded toolbar every row is
  // already full, so it floats as a tab above the top-right corner instead
  // of adding a row.
  const collapseToggle = (floating = false) => (
    <button
      data-ink-collapse
      className={cn(
        btn,
        "flex-col gap-0.5 px-2 text-ink-soft",
        floating &&
          "absolute bottom-full right-0 mb-1.5 border border-line bg-surface-raised/95 shadow-soft backdrop-blur-md",
      )}
      aria-label={collapsed ? "그리기 도구 펼치기" : "그리기 도구 접기"}
      aria-expanded={!collapsed}
      onClick={toggleCollapsed}
    >
      {collapsed ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
      <span className="text-[10px]">{collapsed ? "펼치기" : "접기"}</span>
    </button>
  );
  const range = (
    label: string,
    value: number,
    min: number,
    max: number,
    step: number,
    change: (n: number) => void,
  ) => (
    <label className="block text-xs text-ink-soft">
      {label} · {Math.round(value * 100) / 100}
      <input
        className="block h-11 w-full accent-brand"
        aria-label={label}
        type="range"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => change(Number(e.target.value))}
      />
    </label>
  );
  const swatches = (colors: readonly string[]) => (
    <div className="flex flex-wrap gap-1.5">
      {colors.map((color) => (
        <button
          key={color}
          aria-label={"펜 색 " + color}
          aria-pressed={settings.color === color}
          className={cn(btn, settings.color === color && "ring-2 ring-brand")}
          onClick={() => chooseColor(color)}
        >
          <span
            className="h-7 w-7 rounded-full border border-black/10"
            style={{ background: color }}
          />
        </button>
      ))}
    </div>
  );
  return (
    <>
      {!drawing && (
        <div className="absolute left-1/2 top-2 z-30 -translate-x-1/2 rounded-2xl border border-line bg-surface-raised/95 shadow-soft">
          {modebar}
        </div>
      )}
      {drawing && (
        <div
          ref={toolbarRef}
          data-ink-toolbar
          data-collapsed={collapsed || undefined}
          data-roomy={roomy || undefined}
          style={{ bottom: "calc(.75rem + env(safe-area-inset-bottom))" }}
          className={cn(
            "absolute inset-x-2 z-30 mx-auto w-fit rounded-2xl border border-line bg-surface-raised/95 p-1 shadow-float backdrop-blur-md transition-opacity duration-200",
            // Mid-stroke, step out of the way so the ink under the toolbar stays visible.
            busy && "pointer-events-none opacity-20",
          )}
        >
          {collapsed ? (
            <div
              role="toolbar"
              aria-label="접힌 그리기 도구"
              className="flex justify-center gap-0.5 p-1"
            >
              {(roomy
                ? modes
                : modes.filter((mode) => compactModes.includes(mode.id))
              ).map(modeButton)}
              {undoButton}
              {collapseToggle()}
            </div>
          ) : (
            <>
              <div className={cn("flex", roomy ? "items-center" : "flex-col")}>
                <div
                  data-ink-brushbar
                  role="toolbar"
                  aria-label="빠른 그리기 도구"
                  className={cn(
                    "flex justify-center gap-0.5 border-line",
                    roomy ? "border-r pr-1" : "border-b pb-1",
                  )}
                >
                  {BRUSHES.map((b) => {
                    const paint = brushPaintSettings(settings, b);
                    return (
                      <button
                        key={b}
                        aria-label={BRUSH_NAMES[b] + " 도구"}
                        aria-pressed={tool === "pen" && brush === b}
                        disabled={busy}
                        onClick={() => chooseBrush(b)}
                        className={cn(
                          btn,
                          "w-11 flex-col gap-0 px-0",
                          tool === "pen" &&
                            brush === b &&
                            "bg-brand text-brand-contrast hover:!bg-brand",
                        )}
                      >
                        <svg
                          viewBox="0 0 50 16"
                          className="h-4 w-8"
                          aria-hidden="true"
                        >
                          <AnalogMark
                            item={{
                              id: "quick-" + b,
                              brush: b,
                              color: paint.color ?? settings.color,
                              opacity: paint.opacity ?? settings.opacity,
                              width:
                                b === "branch"
                                  ? 7
                                  : Math.min(10, BRUSH_WIDTH[b] * 0.35),
                              seed: 7,
                              materialStyle: settings.materialStyle,
                              branchStyle:
                                b === "branch" || b === "brush"
                                  ? "hand-v1"
                                  : undefined,
                              points: [
                                { x: 5, y: 10, pressure: 0.75 },
                                { x: 22, y: 6, pressure: 1 },
                                { x: 45, y: 9, pressure: 0.65 },
                              ],
                            }}
                          />
                        </svg>
                        <span className="text-[10px]">{brushLabels[b]}</span>
                      </button>
                    );
                  })}
                </div>
                {modebar}
              </div>
              {selectedItems.length === 1 &&
                selected &&
                isStroke(selected) &&
                (selected.brush === "brush" || selected.brush === "branch") && (
                  <button
                    className={cn(btn, "w-full border-t border-line")}
                    disabled={busy || !!selected.erasures?.length}
                    title={
                      selected.erasures?.length
                        ? "부분 지운 획은 곡선을 다듬을 수 없습니다"
                        : undefined
                    }
                    onClick={() =>
                      setTool(tool === "reshape" ? "select" : "reshape")
                    }
                  >
                    <Spline size={16} />
                    {tool === "reshape" ? "곡선 다듬기 완료" : "곡선 다듬기"}
                  </button>
                )}
              {selectedItems.length === 1 &&
              selected &&
              isStroke(selected) &&
              selected.erasures?.length ? (
                <p className="px-2 py-1 text-center text-[10px] text-ink-soft">
                  부분 지운 획은 곡선 다듬기를 지원하지 않습니다.
                </p>
              ) : null}
              <div
                className={cn(
                  "flex border-t border-line pt-1",
                  roomy ? "items-center justify-center" : "flex-col",
                )}
              >
                {tool === "pen" && (
                  <div
                    data-ink-colors
                    role="group"
                    aria-label="빠른 색상"
                    className={cn(
                      "flex justify-center border-line",
                      roomy ? "border-r pr-1" : "border-b pb-1",
                    )}
                  >
                    {swatches(softBrush ? MARKER_PALETTE : inkPalette)}
                  </div>
                )}
                {selectedItems.length > 0 &&
                  (tool === "select" || tool === "reshape") && (
                    <div
                      className={cn(
                        "flex justify-center overflow-x-auto border-line",
                        roomy ? "border-r pr-1" : "border-b pb-1",
                      )}
                      role="toolbar"
                      aria-label="선택 항목 변환"
                    >
                      <button
                        className={btn}
                        disabled={busy}
                        aria-label="선택 항목 작게"
                        onClick={() => transform(1 / 1.15, 0)}
                      >
                        <ZoomOut size={17} />
                      </button>
                      <button
                        className={btn}
                        disabled={busy}
                        aria-label="선택 항목 크게"
                        onClick={() => transform(1.15, 0)}
                      >
                        <ZoomIn size={17} />
                      </button>
                      <button
                        className={btn}
                        disabled={busy}
                        aria-label="선택 항목 왼쪽 회전"
                        onClick={() => transform(1, -15)}
                      >
                        <RotateCcw size={17} />
                      </button>
                      <button
                        className={btn}
                        disabled={busy}
                        aria-label="선택 항목 오른쪽 회전"
                        onClick={() => transform(1, 15)}
                      >
                        <RotateCw size={17} />
                      </button>
                      <button
                        className={btn}
                        disabled={busy}
                        aria-label="선택 항목 맨 앞으로"
                        onClick={bringForward}
                      >
                        <Layers size={17} />
                      </button>
                      <button
                        className={btn}
                        disabled={busy}
                        aria-label="선택 항목 삭제"
                        onClick={() =>
                          useMindMapStore
                            .getState()
                            .eraseInkStrokes(selectedIds)
                        }
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  )}
                {tool === "eraser" && (
                  <div
                    className={cn(
                      "flex justify-center gap-1 border-line",
                      roomy ? "border-r pr-1" : "border-b pb-1",
                    )}
                    role="group"
                    aria-label="지우개 방식"
                  >
                    {(["partial", "stroke"] as const).map((mode) => (
                      <button
                        key={mode}
                        className={cn(
                          btn,
                          (settings.eraserMode ?? "stroke") === mode &&
                            "bg-brand text-brand-contrast hover:!bg-brand",
                        )}
                        aria-pressed={
                          (settings.eraserMode ?? "stroke") === mode
                        }
                        disabled={busy}
                        onClick={() => setSettings({ eraserMode: mode })}
                      >
                        {mode === "partial" ? "부분 지우기" : "획 지우기"}
                      </button>
                    ))}
                  </div>
                )}
                <div
                  className={cn(
                    "flex justify-center gap-0.5",
                    roomy ? "pl-1" : "pt-1",
                  )}
                  role="toolbar"
                  aria-label="손그림 도구"
                >
                  <button
                    className={cn(btn, "flex-col w-16 px-0 text-ink")}
                    disabled={busy}
                    aria-label="그리기 도구"
                    onClick={() => setOptions(true)}
                  >
                    <span className="flex gap-1">
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ background: settings.color }}
                      />
                      <SlidersHorizontal size={14} />
                    </span>
                    <span className="text-[10px]">
                      설정 · {settings.width}px
                    </span>
                  </button>
                  {undoButton}
                  <button
                    className={btn}
                    disabled={busy || !redo}
                    aria-label="손그림 다시 실행"
                    onClick={() => useMindMapStore.getState().redo()}
                  >
                    <Redo2 size={17} />
                  </button>
                  <button
                    className={btn}
                    disabled={busy}
                    aria-label="축소"
                    onClick={() => {
                      const s = useMindMapStore.getState();
                      s.noteCameraIntent();
                      void s.flow?.zoomOut();
                    }}
                  >
                    <ZoomOut size={17} />
                  </button>
                  <button
                    className={btn}
                    disabled={busy}
                    aria-label="확대"
                    onClick={() => {
                      const s = useMindMapStore.getState();
                      s.noteCameraIntent();
                      void s.flow?.zoomIn();
                    }}
                  >
                    <ZoomIn size={17} />
                  </button>
                  <button
                    className={btn}
                    disabled={busy}
                    aria-label="노드와 잉크 화면 맞춤"
                    onClick={() => useMindMapStore.getState().fitToView()}
                  >
                    <Scan size={17} />
                  </button>
                  {roomy && collapseToggle()}
                </div>
              </div>
              {!roomy && collapseToggle(true)}
              <p
                className="px-1 pt-1 text-center text-[10px] text-ink-soft"
                aria-live="polite"
              >
                {tool === "select"
                  ? selectedItems.length > 1
                    ? `${selectedItems.length}개 선택 · 끌어서 함께 이동`
                    : "획·그림을 탭하고 끌기 · Shift로 추가 선택"
                  : tool === "lasso"
                    ? "획·그림을 둘러싸기 → 선택 모드에서 함께 이동"
                    : tool === "reshape"
                      ? "시작·중간·끝 손잡이를 끌어 곡선 다듬기"
                      : tool === "eraser"
                        ? settings.eraserMode === "partial"
                          ? "닿은 부분만 지우기 · 실행 취소로 복원"
                          : "닿은 획·그림 지우기"
                        : tool === "pan"
                          ? "한 손가락 이동 · 두 손가락 확대"
                          : tool === "label"
                            ? "도구함에서 글씨 입력 → 화면 탭"
                            : tool === "stamp"
                              ? "탭해서 그림 · 끌어서 크기 정하기"
                              : brush === "branch"
                                ? "시작에서 끝으로 끌기 · 두 손가락 이동"
                                : "자유 필기 · 펜/손가락 그리기 · 두 손가락 이동"}
              </p>
            </>
          )}
        </div>
      )}
      {board === "blank" && !inkItems(ink).length && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-8 text-center text-sm text-ink-faint">
          <p>
            빈 종이에 자유롭게 그려보세요.
            <br />
            <span className="text-xs">
              가지·손글씨·채색 그림을 직접 · 보조 도구는 선택 사항
            </span>
          </p>
        </div>
      )}
      <Modal
        open={options}
        onClose={() => setOptions(false)}
        title="그리기 도구"
        className="max-w-md"
      >
        <div
          className="mb-3 flex flex-wrap gap-1"
          role="tablist"
          aria-label="도구함 섹션"
        >
          {["도구", "색", "그림/글씨", "종이", "예제"].map((p) => (
            <button
              key={p}
              role="tab"
              aria-selected={panel === p}
              onClick={() => setPanel(p)}
              className={cn(
                btn,
                "px-2",
                panel === p && "bg-brand text-brand-contrast hover:!bg-brand",
              )}
            >
              {p}
            </button>
          ))}
        </div>
        {panel === "도구" && (
          <>
            <div className="grid grid-cols-3 gap-2">
              {BRUSHES.map((b) => (
                <button
                  key={b}
                  aria-label={BRUSH_NAMES[b] + " 도구"}
                  aria-pressed={brush === b && tool === "pen"}
                  onClick={() => chooseBrush(b)}
                  className={cn(
                    "min-h-20 rounded-xl border border-line p-2 text-xs",
                    brush === b && "ring-2 ring-brand",
                  )}
                >
                  <svg viewBox="0 0 100 35" className="h-8 w-full">
                    <AnalogMark
                      item={{
                        id: "sample-" + b,
                        brush: b,
                        color:
                          brushPaintSettings(settings, b).color ??
                          settings.color,
                        opacity:
                          brushPaintSettings(settings, b).opacity ??
                          settings.opacity,
                        width: b === "branch" ? 15 : BRUSH_WIDTH[b] * 0.65,
                        seed: 7,
                        materialStyle: settings.materialStyle,
                        branchStyle: b === "branch" ? "hand-v1" : undefined,
                        points: Array.from({ length: 30 }, (_, i) => ({
                          x: 10 + i * 2.6,
                          y: 18 + Math.sin(i / 7) * 6,
                          pressure: 1,
                        })),
                      }}
                    />
                  </svg>
                  {BRUSH_NAMES[b]}
                </button>
              ))}
            </div>
            {(brush === "brush" || brush === "branch") && (
              <div
                className="mt-3 grid grid-cols-2 gap-2"
                role="group"
                aria-label="가지 필치"
              >
                {(["classic", "hand-v1"] as const).map((style) => (
                  <button
                    key={style}
                    className={cn(
                      btn.replace("hover:bg-surface-sunken", ""),
                      "border border-line",
                      (settings.branchStyle ?? "classic") === style &&
                        "bg-brand text-brand-contrast hover:!bg-brand hover:bg-brand",
                      (settings.branchStyle ?? "classic") !== style &&
                        "hover:bg-surface-sunken",
                    )}
                    aria-pressed={(settings.branchStyle ?? "classic") === style}
                    onClick={() =>
                      setSettings({
                        branchStyle: style,
                        ...(style === "hand-v1"
                          ? { taper: 0.94, texture: 0.45 }
                          : {}),
                      })
                    }
                  >
                    {style === "classic" ? "기본 붓터치" : "손그림 가지"}
                  </button>
                ))}
              </div>
            )}
            <div
              className="mt-3 grid grid-cols-2 gap-2"
              role="group"
              aria-label="재료 표현"
            >
              {(["classic", "grain-v1"] as const).map((style) => (
                <button
                  key={style}
                  className={cn(
                    btn,
                    "border border-line",
                    (settings.materialStyle ?? "classic") === style &&
                      "bg-brand text-brand-contrast hover:!bg-brand",
                  )}
                  aria-pressed={(settings.materialStyle ?? "classic") === style}
                  onClick={() => setSettings({ materialStyle: style })}
                >
                  {style === "classic" ? "기본 필치" : "재료 필치"}
                </button>
              ))}
            </div>
            <p className="mt-1 text-xs text-ink-soft">
              재료 필치로 색연필의 종이 결, 마커의 납작한 닙, 붓의 안료를
              표현합니다.
            </p>
            {(brush === "brush" || brush === "branch") && (
              <label className="mt-2 flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={settings.connectBranches ?? false}
                  onChange={(e) =>
                    setSettings({
                      connectBranches: e.target.checked,
                      ...(e.target.checked ? { branchStyle: "hand-v1" } : {}),
                    })
                  }
                />
                가지 연결 보조
              </label>
            )}
            {(brush === "brush" || brush === "branch") &&
              settings.connectBranches && (
                <p className="text-xs text-ink-soft">
                  가까운 가지에서 시작하면 연결됩니다. Alt를 누르면 자유롭게
                  시작합니다.
                </p>
              )}
            <div className="mt-4 space-y-1">
              {range("펜 굵기", settings.width, 1, 64, 1, (width) =>
                setSettings({ width }),
              )}
              {range(
                "불투명도",
                settings.opacity ?? 1,
                0.1,
                1,
                0.05,
                (opacity) => setSettings({ opacity }),
              )}
              {brush === "pencil" &&
                range(
                  "색연필 결",
                  settings.texture ?? 0.7,
                  0,
                  1,
                  0.05,
                  (texture) => setSettings({ texture }),
                )}
              {(brush === "brush" || brush === "branch") &&
                range("가늘어짐", settings.taper ?? 0.8, 0, 1, 0.05, (taper) =>
                  setSettings({ taper }),
                )}
              {(brush === "brush" || brush === "branch") &&
                settings.branchStyle === "hand-v1" &&
                range(
                  "가지 손맛",
                  settings.texture ?? 0.45,
                  0,
                  1,
                  0.05,
                  (texture) => setSettings({ texture }),
                )}
              {brush === "branch" &&
                range(
                  "가지 곡선",
                  settings.curve ?? 0.25,
                  -1,
                  1,
                  0.05,
                  (curve) => setSettings({ curve }),
                )}
            </div>
            <p className="text-xs text-ink-soft">
              필압이 있으면 반영합니다. 브러시·가지는 필압 없이도 자연스러운
              굵기를 만듭니다. 손그림 가지는 굵은 시작에서 가는 끝으로, 브러시는
              직접 그린 궤적 그대로 이어집니다.
            </p>
          </>
        )}
        {panel === "색" && (
          <>
            {softBrush ? (
              <>
                <p className="mb-2 text-xs text-ink-soft">
                  글씨 위에 칠하기 좋은 연한 색
                </p>
                {swatches(MARKER_PALETTE)}
              </>
            ) : (
              <>
                <div className="mb-3 flex gap-1">
                  {Object.keys(PALETTES).map((p) => (
                    <button
                      key={p}
                      className={cn(
                        btn,
                        palette === p &&
                          "bg-brand text-brand-contrast hover:!bg-brand",
                      )}
                      onClick={() => setPalette(p as keyof typeof PALETTES)}
                    >
                      {p}
                    </button>
                  ))}
                </div>
                {swatches(PALETTES[palette])}
                <p className="mb-1 mt-3 text-xs text-ink-soft">기본 색</p>
                {swatches([
                  "#2563eb",
                  "#0f172a",
                  "#dc2626",
                  "#16a34a",
                  "#9333ea",
                  "#f4c343",
                ])}
                <p className="mb-1 mt-3 text-xs text-ink-soft">최근 색</p>
                {swatches(settings.recentColors ?? [])}
              </>
            )}
            <label className="mt-3 flex h-11 items-center gap-3 text-sm">
              직접 선택
              <input
                aria-label="직접 펜 색 선택"
                type="color"
                value={settings.color}
                onChange={(e) => chooseColor(e.target.value)}
                className="h-11 w-14"
              />
            </label>
          </>
        )}
        {panel === "그림/글씨" && (
          <>
            <div className="grid grid-cols-5 gap-1">
              {STAMPS.map((shape) => (
                <button
                  key={shape}
                  aria-label={shapeNames[shape] + " 그림"}
                  className={cn(
                    "flex min-h-16 flex-col items-center rounded-xl p-1 text-[10px]",
                    tool === "stamp" &&
                      settings.shape === shape &&
                      "bg-brand/10 ring-1 ring-brand",
                  )}
                  onClick={() => {
                    setTool("stamp");
                    setSettings({ shape });
                  }}
                >
                  <svg viewBox="0 0 100 100" className="h-8 w-8">
                    <AnalogMark
                      item={{
                        id: "s" + shape,
                        kind: "stamp",
                        shape,
                        x: 50,
                        y: 50,
                        width: 90,
                        height: 90,
                        color: settings.color,
                        fill: false,
                        fontSize: 28,
                      }}
                    />
                  </svg>
                  {shapeNames[shape]}
                </button>
              ))}
            </div>
            <label className="my-3 flex h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={settings.fill ?? false}
                onChange={(e) => setSettings({ fill: e.target.checked })}
                className="h-5 w-5"
              />
              그림 색 채우기
            </label>
            <input
              aria-label="핵심어 라벨"
              className="h-11 w-full rounded-xl border border-line bg-surface-sunken px-3 text-sm"
              value={settings.text ?? "핵심어"}
              maxLength={40}
              onChange={(e) => setSettings({ text: e.target.value })}
            />
            {range("글씨 크기", settings.fontSize ?? 28, 8, 96, 1, (fontSize) =>
              setSettings({ fontSize }),
            )}
            <label className="my-2 flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={settings.labelOnBranch ?? false}
                onChange={(e) =>
                  setSettings({ labelOnBranch: e.target.checked })
                }
              />
              가까운 가지 위에 글씨 놓기
            </label>
            <button
              className={cn(
                btn,
                "w-full bg-brand text-brand-contrast hover:!bg-brand",
              )}
              onClick={() => {
                setTool("label");
                setOptions(false);
              }}
            >
              이 글씨를 화면에 놓기
            </button>
          </>
        )}
        {panel === "종이" && (
          <>
            <div className="flex gap-1">
              {(["none", "white", "cream", "kraft"] as const).map((kind, i) => (
                <button
                  key={kind}
                  className={cn(
                    btn,
                    paper.kind === kind &&
                      "bg-brand text-brand-contrast hover:!bg-brand",
                  )}
                  onClick={() =>
                    useMindMapStore.getState().setInkPaper({ ...paper, kind })
                  }
                >
                  {["기존", "백지", "크림", "크라프트"][i]}
                </button>
              ))}
            </div>
            {range("종이 결", paper.texture, 0, 1, 0.05, (texture) =>
              useMindMapStore.getState().setInkPaper({ ...paper, texture }),
            )}
            <p className="text-xs text-ink-soft">
              종이와 결은 이 문서의 이미지 출력·JSON·실행 취소에도 남습니다.
            </p>
          </>
        )}
        {panel === "예제" && (
          <div className="space-y-2">
            {(["map", "swatches"] as const).map((k) => (
              <button
                key={k}
                className={cn(btn, "w-full border border-line")}
                onClick={() => {
                  useMindMapStore
                    .getState()
                    .importJson(exportDocumentJson(studioDocument(k)));
                  setOptions(false);
                }}
              >
                새 문서로{" "}
                {k === "map" ? "생각의 정원 열기" : "도구 자국 비교 열기"}
              </button>
            ))}
            <button
              className={cn(btn, "w-full border border-line")}
              onClick={() => {
                useMindMapStore
                  .getState()
                  .importJson(exportDocumentJson(branchStudyDocument()));
                setOptions(false);
              }}
            >
              새 문서로 가지 필치 비교 열기
            </button>
            <button
              className={cn(btn, "w-full border border-line")}
              onClick={() => {
                useMindMapStore
                  .getState()
                  .importJson(exportDocumentJson(editingStudioDocument()));
                setOptions(false);
              }}
            >
              새 문서로 손그림 편집 연습 열기
            </button>
            <p className="text-xs text-ink-soft">
              기존 문서는 그대로 보존하며 새 예제를 엽니다.
            </p>
          </div>
        )}
        {selected && selectedItems.length === 1 && (
          <div className="mt-4 border-t border-line pt-3">
            <button
              className={cn(btn, "w-full border border-line")}
              onClick={() => {
                const patch = isStroke(selected)
                  ? {
                      color: settings.color,
                      width: settings.width,
                      brush,
                      opacity: settings.opacity ?? 1,
                      texture: settings.texture ?? 0.7,
                      taper: settings.taper ?? 0.8,
                      branchStyle: settings.branchStyle ?? "classic",
                      curve: settings.curve ?? 0.25,
                      materialStyle: settings.materialStyle ?? "classic",
                    }
                  : selected.kind === "label"
                    ? {
                        color: settings.color,
                        text: settings.text || selected.text,
                        fontSize: settings.fontSize ?? selected.fontSize,
                        width: Math.max(
                          20,
                          [...(settings.text || selected.text || "")].reduce(
                            (n, c) => n + (/[^\x00-\x7F]/.test(c) ? 1 : 0.6),
                            0,
                          ) * (settings.fontSize ?? selected.fontSize),
                        ),
                        height: (settings.fontSize ?? selected.fontSize) * 1.5,
                      }
                    : { color: settings.color, fill: settings.fill ?? false };
                useMindMapStore.getState().updateInkItem(selected.id, patch);
              }}
            >
              선택 항목에 옵션 적용
            </button>
            <button
              className={cn(btn, "w-full")}
              onClick={() =>
                useMindMapStore.getState().reorderInk(selected.id, false)
              }
            >
              <ArrowDownToLine size={16} />맨 뒤로 보내기
            </button>
          </div>
        )}
        <div className="mt-4 flex gap-2 border-t border-line pt-3">
          <button
            className={cn(btn, "flex-1 text-red-600")}
            disabled={!inkItems(ink).length}
            aria-label="잉크 전체 지우기"
            onClick={() => {
              setOptions(false);
              setClear(true);
            }}
          >
            <Trash2 size={17} />
            전체 지우기
          </button>
          <button
            className={cn(
              btn,
              "flex-1 bg-brand text-brand-contrast hover:!bg-brand",
            )}
            onClick={() => setOptions(false)}
          >
            완료
          </button>
        </div>
      </Modal>
      <Modal
        open={clear}
        onClose={() => setClear(false)}
        title="잉크를 모두 지울까요?"
        description="획·그림·라벨만 지웁니다. 노드와 종이는 유지하며 실행 취소로 복원합니다."
        className="max-w-sm"
      >
        <div className="flex justify-end gap-2">
          <button className={btn} onClick={() => setClear(false)}>
            취소
          </button>
          <button
            className={cn(btn, "bg-red-600 text-white")}
            onClick={() => {
              useMindMapStore.getState().clearInk();
              setClear(false);
            }}
          >
            잉크만 지우기
          </button>
        </div>
      </Modal>
    </>
  );
}
