import { normalizeCard, type CardSpec } from "./cards";
export const MAX_TIMELINE_SEC = 1800;
export const MAX_OVERLAYS = 100;
export const MAX_TEXT_CARDS = 100;
export const MAX_TEXT_LENGTH = 500;

export type OverlayLayout = "custom" | "reaction" | "commentary" | "center16x9";

export type OverlayKind = "video" | "image";

/** Image overlay MIME types accepted for upload. */
export const IMAGE_OVERLAY_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

export interface VideoOverlay {
  /** Set when this image overlay is a Studio card; keeps its text so it can be edited. */
  card?: CardSpec;
  id: string;
  /** Omitted means "video" (legacy manifests). Images hold a still for durationSec. */
  kind?: OverlayKind;
  name: string;
  objectPath: string;
  startSec: number;
  durationSec: number;
  trimStart: number;
  x: number;
  y: number;
  width: number;
  height: number;
  layout: OverlayLayout;
  volume: number;
  /** Silence the main video while this clip plays, so only the overlay is heard. */
  muteMain?: boolean;
  cornerRadius: number;
  borderWidth: number;
  borderColor: string;
  /** contain (default) letterboxes the source; cover crops it to fill the box (presenter windows). */
  fit?: OverlayFit;
  /** Cover framing: the point kept in view (0..1, centre 0.5) and zoom (1..3). */
  focusX?: number;
  focusY?: number;
  zoom?: number;
  /** Presenter split layouts: while active, the main timeline is fitted inside this frame. */
  contentFrame?: ContentFrame;
}

export type OverlayFit = "contain" | "cover";

export interface ContentFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TextCard {
  id: string;
  text: string;
  startSec: number;
  durationSec: number;
  x: number;
  y: number;
  fontSize: number;
  color: string;
  backgroundColor: string;
}

export const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

const HEX = /^#[0-9a-fA-F]{6}$/;
const hex = (v: unknown, fallback: string) => (typeof v === "string" && HEX.test(v) ? v.toLowerCase() : fallback);
const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

export function overlayId() {
  return "ov_" + Math.random().toString(36).slice(2, 10);
}

export function storageUrl(objectPath: string) {
  return `/api/storage${objectPath}`;
}

// Classic layouts reset any presenter-only settings left by a presenter preset.
const CLASSIC_RESET = { fit: undefined, contentFrame: undefined };

export const LAYOUT_PRESETS: Record<"reactionRight" | "reactionLeft" | "commentary", Pick<VideoOverlay, "x" | "y" | "width" | "height" | "layout" | "cornerRadius" | "fit" | "contentFrame">> = {
  reactionRight: { x: 0.64, y: 0.05, width: 0.33, height: 0.5, layout: "reaction", cornerRadius: 0, ...CLASSIC_RESET },
  reactionLeft: { x: 0.03, y: 0.05, width: 0.33, height: 0.5, layout: "reaction", cornerRadius: 0, ...CLASSIC_RESET },
  commentary: { x: 0, y: 0, width: 1, height: 1, layout: "commentary", cornerRadius: 0, ...CLASSIC_RESET },
};

export type Orientation = "landscape" | "portrait";
export type PresenterLayoutId = "pipCircle" | "pipBox" | "split" | "stacked" | "fullPresenter";

export const PRESENTER_LAYOUTS: { id: PresenterLayoutId; label: string; hint: string }[] = [
  { id: "pipCircle", label: "Corner circle", hint: "Content full screen, presenter in a circle bottom-right" },
  { id: "pipBox", label: "Corner window", hint: "Content full screen, presenter in a rounded box bottom-right" },
  { id: "split", label: "Split screen 50/50", hint: "Presenter panel on the left, story on the right, over a soft blurred backdrop. Resize the panel and use Framing to centre your face." },
  { id: "stacked", label: "Stacked (Shorts)", hint: "Story on top, presenter below, over a soft blurred backdrop; best for 9:16" },
  { id: "fullPresenter", label: "Presenter full", hint: "Presenter fills the frame for talking-head moments" },
];

const STACKED_INSET = { x: 0.05, y: 0.53, width: 0.9, height: 0.42, cornerRadius: 0.015, contentFrame: { x: 0.05, y: 0.05, width: 0.9, height: 0.42 } };

type PresenterPatch = Pick<VideoOverlay, "x" | "y" | "width" | "height" | "layout" | "cornerRadius" | "borderWidth" | "fit" | "contentFrame">;

/**
 * Geometry for a presenter layout. Normalized units are fractions of the
 * frame, so a pixel-square window (for circles) needs width = height * H / W.
 */
export function presenterLayout(id: PresenterLayoutId, orientation: Orientation): PresenterPatch {
  const aspect = orientation === "portrait" ? 9 / 16 : 16 / 9; // W / H
  const margin = 0.03;
  const base = { layout: "custom" as const, fit: "cover" as const, contentFrame: undefined, borderWidth: 0 };
  switch (id) {
    case "pipCircle": {
      const width = orientation === "portrait" ? 0.36 : 0.19;
      const height = Math.min(0.6, width * aspect);
      return { ...base, width, height, x: 1 - width - margin, y: 1 - height - margin * aspect, cornerRadius: 0.5 };
    }
    case "pipBox": {
      const width = orientation === "portrait" ? 0.42 : 0.3;
      const height = width * aspect * (9 / 16); // 16:9 window in pixels
      return { ...base, width, height, x: 1 - width - margin, y: 1 - height - margin * aspect, cornerRadius: 0.02, borderWidth: 0.003 };
    }
    // Split layouts inset both panels over a blurred backdrop of the story, so
    // the presenter panel can be resized and moved; framing centres the face.
    case "split":
      return orientation === "portrait"
        ? { ...base, ...STACKED_INSET, borderWidth: 0.002 }
        : { ...base, x: 0.04, y: 0.1, width: 0.44, height: 0.8, cornerRadius: 0.03, borderWidth: 0.003, contentFrame: { x: 0.52, y: 0.1, width: 0.44, height: 0.8 } };
    case "stacked":
      return { ...base, ...STACKED_INSET, borderWidth: 0.002 };
    case "fullPresenter":
      return { ...base, x: 0, y: 0, width: 1, height: 1, cornerRadius: 0 };
  }
}

/**
 * Which presenter layout an overlay is using, worked out from its shape so it
 * still reads as selected after the panel is resized or reframed. In 9:16 the
 * split and stacked layouts are the same, so both count.
 */
export function activePresenterLayouts(
  o: Pick<VideoOverlay, "layout" | "fit" | "x" | "y" | "width" | "height" | "cornerRadius" | "contentFrame">,
  orientation: Orientation,
): PresenterLayoutId[] {
  if (o.layout !== "custom" || o.fit !== "cover") return [];
  if (o.contentFrame) {
    if (orientation === "portrait") return ["split", "stacked"];
    return o.y > 0.45 && o.width > 0.7 ? ["stacked"] : ["split"];
  }
  if (o.width >= 0.99 && o.height >= 0.99) return ["fullPresenter"];
  return (o.cornerRadius ?? 0) >= 0.4 ? ["pipCircle"] : ["pipBox"];
}

/** CSS for a cover-fit overlay's framing, matching the renderer's crop. */
export function coverFramingStyle(o: Pick<VideoOverlay, "focusX" | "focusY" | "zoom">): { objectPosition: string; transform?: string; transformOrigin: string } {
  const pos = `${(o.focusX ?? 0.5) * 100}% ${(o.focusY ?? 0.5) * 100}%`;
  const zoom = o.zoom ?? 1;
  return { objectPosition: pos, transformOrigin: pos, ...(zoom > 1 ? { transform: `scale(${zoom})` } : {}) };
}

/** CSS box for the main preview media: the full stage, or the active content frame. */
export function contentFrameStyle(frame: ContentFrame | null): { left: string; top: string; width: string; height: string } {
  const f = frame ?? { x: 0, y: 0, width: 1, height: 1 };
  return { left: `${f.x * 100}%`, top: `${f.y * 100}%`, width: `${f.width * 100}%`, height: `${f.height * 100}%` };
}

/** The content frame in effect at time t (first active overlay that defines one). */
export function activeContentFrame(overlays: VideoOverlay[], t: number): ContentFrame | null {
  return overlays.find((o) => o.contentFrame && isActiveAt(o, t))?.contentFrame ?? null;
}

export const OVERLAY_BORDER_PRESETS = [
  { name: "None", color: "#ffffff", width: 0 },
  { name: "White", color: "#ffffff", width: 0.003 },
  { name: "Gold", color: "#f5c451", width: 0.003 },
  { name: "Violet", color: "#a855f7", width: 0.003 },
  { name: "Cyan", color: "#22d3ee", width: 0.003 },
] as const;

export function normalizeOverlay(raw: unknown): VideoOverlay | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.objectPath !== "string" || !o.objectPath) return null;
  const width = clamp(num(o.width, 0.33), 0.05, 1);
  const height = clamp(num(o.height, 0.5), 0.05, 1);
  const layout: OverlayLayout = o.layout === "reaction" || o.layout === "commentary" || o.layout === "center16x9" ? o.layout : "custom";
  const isImage = o.kind === "image";
  return {
    ...(isImage ? { kind: "image" as const } : {}),
    id: typeof o.id === "string" && o.id ? o.id : overlayId(),
    name: typeof o.name === "string" ? o.name : "Overlay clip",
    objectPath: o.objectPath,
    startSec: clamp(num(o.startSec, 0), 0, MAX_TIMELINE_SEC),
    durationSec: clamp(num(o.durationSec, 5), 0.3, MAX_TIMELINE_SEC),
    trimStart: isImage ? 0 : clamp(num(o.trimStart, 0), 0, MAX_TIMELINE_SEC),
    x: clamp(num(o.x, 0), 0, 1 - width),
    y: clamp(num(o.y, 0), 0, 1 - height),
    width,
    height,
    layout,
    volume: isImage ? 0 : clamp(num(o.volume, 0.25), 0, 1),
    ...(!isImage && o.muteMain === true ? { muteMain: true } : {}),
    cornerRadius: clamp(num(o.cornerRadius, 0), 0, 0.5),
    borderWidth: clamp(num(o.borderWidth, 0), 0, 0.02),
    borderColor: hex(o.borderColor, "#ffffff"),
    ...(o.fit === "cover" ? { fit: "cover" as const } : {}),
    ...(typeof o.focusX === "number" && Number.isFinite(o.focusX) ? { focusX: clamp(o.focusX, 0, 1) } : {}),
    ...(typeof o.focusY === "number" && Number.isFinite(o.focusY) ? { focusY: clamp(o.focusY, 0, 1) } : {}),
    ...(typeof o.zoom === "number" && Number.isFinite(o.zoom) ? { zoom: clamp(o.zoom, 1, 3) } : {}),
    ...normalizeContentFrame(o.contentFrame),
    ...(isImage && normalizeCard(o.card) ? { card: normalizeCard(o.card)! } : {}),
  };
}

function normalizeContentFrame(raw: unknown): { contentFrame?: ContentFrame } {
  if (!raw || typeof raw !== "object") return {};
  const f = raw as Record<string, unknown>;
  const width = clamp(num(f.width, 1), 0.05, 1);
  const height = clamp(num(f.height, 1), 0.05, 1);
  return { contentFrame: { x: clamp(num(f.x, 0), 0, 1 - width), y: clamp(num(f.y, 0), 0, 1 - height), width, height } };
}

export function normalizeTextCard(raw: unknown): TextCard | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.text !== "string") return null;
  return {
    id: typeof o.id === "string" && o.id ? o.id : overlayId(),
    text: o.text,
    startSec: clamp(num(o.startSec, 0), 0, MAX_TIMELINE_SEC),
    durationSec: clamp(num(o.durationSec, 4), 0.3, MAX_TIMELINE_SEC),
    x: clamp(num(o.x, 0.05), 0, 0.98),
    y: clamp(num(o.y, 0.75), 0, 0.98),
    fontSize: clamp(num(o.fontSize, 0.06), 0.01, 0.15),
    color: hex(o.color, "#ffffff"),
    backgroundColor: hex(o.backgroundColor, "#111111"),
  };
}

export function normalizeOverlayList(raw: unknown): VideoOverlay[] {
  return Array.isArray(raw) ? raw.map(normalizeOverlay).filter((o): o is VideoOverlay => !!o) : [];
}

export function normalizeTextCardList(raw: unknown): TextCard[] {
  return Array.isArray(raw) ? raw.map(normalizeTextCard).filter((o): o is TextCard => !!o) : [];
}

export const isImageOverlay = (o: Pick<VideoOverlay, "kind">) => o.kind === "image";

export function isActiveAt(item: { startSec: number; durationSec: number }, t: number) {
  return t >= item.startSec && t < item.startSec + item.durationSec;
}

export const END_TOLERANCE_SEC = 0.05;
export const MAX_SIMULTANEOUS_OVERLAYS = 4;

export interface LayerIssue {
  id: string | null;
  message: string;
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, "0")}`;

// Mirrors the server's render/save validation so invalid timing is blocked in
// the editor instead of failing on submit. Nothing is truncated silently.
export function validateLayers(overlays: VideoOverlay[], textCards: TextCard[], totalSec: number): LayerIssue[] {
  const issues: LayerIssue[] = [];
  if (overlays.length > MAX_OVERLAYS) issues.push({ id: null, message: `${overlays.length} overlays — the limit is ${MAX_OVERLAYS}. Remove ${overlays.length - MAX_OVERLAYS}.` });
  if (textCards.length > MAX_TEXT_CARDS) issues.push({ id: null, message: `${textCards.length} text cards — the limit is ${MAX_TEXT_CARDS}. Remove ${textCards.length - MAX_TEXT_CARDS}.` });
  const limit = totalSec + END_TOLERANCE_SEC;
  overlays.forEach((o, i) => {
    const end = o.startSec + o.durationSec;
    if (end > limit) issues.push({ id: o.id, message: `Overlay ${i + 1} ("${o.name}") ends at ${fmt(end)}, after the main video ends at ${fmt(totalSec)}.` });
  });
  textCards.forEach((t, i) => {
    const end = t.startSec + t.durationSec;
    if (end > limit) issues.push({ id: t.id, message: `Text card ${i + 1} ends at ${fmt(end)}, after the main video ends at ${fmt(totalSec)}.` });
    if (!t.text.trim()) issues.push({ id: t.id, message: `Text card ${i + 1} is empty — type some text or delete it.` });
    if (t.text.length > MAX_TEXT_LENGTH) issues.push({ id: t.id, message: `Text card ${i + 1} is over ${MAX_TEXT_LENGTH} characters.` });
  });
  // Sweep-line for the maximum number of overlays visible at once.
  const events: Array<[number, number]> = [];
  for (const o of overlays) { events.push([o.startSec, 1]); events.push([o.startSec + o.durationSec, -1]); }
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let live = 0;
  for (const [t, d] of events) {
    live += d;
    if (live > MAX_SIMULTANEOUS_OVERLAYS) {
      issues.push({ id: null, message: `${live} overlays (clips and images) show at the same time around ${fmt(t)} — at most ${MAX_SIMULTANEOUS_OVERLAYS} can overlap.` });
      break;
    }
  }
  return issues;
}

/** Clamp a top-left normalized position so a box of the given normalized size stays inside the frame. */
export function containPosition(x: number, y: number, w: number, h: number) {
  return { x: clamp(x, 0, Math.max(0, 1 - w)), y: clamp(y, 0, Math.max(0, 1 - h)) };
}
