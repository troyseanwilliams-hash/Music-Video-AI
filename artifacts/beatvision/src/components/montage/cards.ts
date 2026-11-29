// Card presets for Creator Studio. Each card is drawn on a canvas at the full
// output frame size and placed as a full-frame image overlay, so the preview
// and the export are pixel-identical. Name bars and credit tags are drawn on a
// transparent frame so the video shows through.

export type CardTemplate = "title" | "data" | "number" | "namebar" | "credit";
export interface CardSpec {
  template: CardTemplate;
  /** Template text fields; keys are listed in CARD_TEMPLATES. */
  fields: Record<string, string>;
  bg: string;
  accent: string;
  text: string;
}

export interface CardField { key: string; label: string; placeholder: string; multiline?: boolean; max: number }
export const CARD_TEMPLATES: Record<CardTemplate, { label: string; hint: string; overVideo: boolean; defaultSec: number; fields: CardField[] }> = {
  title: {
    label: "Title card", hint: "Full-screen title with a subtitle", overVideo: false, defaultSec: 4,
    fields: [
      { key: "kicker", label: "Small line above (optional)", placeholder: "NOVEMBER 16–22, 2026", max: 60 },
      { key: "title", label: "Title", placeholder: "One week in November", max: 60 },
      { key: "subtitle", label: "Subtitle", placeholder: "36 filings · 2,610 counted", max: 90 },
    ],
  },
  data: {
    label: "Data card", hint: "Heading and up to three labelled facts", overVideo: false, defaultSec: 8,
    fields: [
      { key: "title", label: "Heading", placeholder: "Boeing Commercial Airplanes", max: 60 },
      { key: "label1", label: "Label 1", placeholder: "The announcement", max: 40 },
      { key: "body1", label: "Text 1", placeholder: "Shrink the division by about 5 percent.", multiline: true, max: 220 },
      { key: "label2", label: "Label 2", placeholder: "The stated reason", max: 40 },
      { key: "body2", label: "Text 2", placeholder: "", multiline: true, max: 220 },
      { key: "label3", label: "Label 3", placeholder: "The headcount", max: 40 },
      { key: "body3", label: "Text 3", placeholder: "", multiline: true, max: 220 },
      { key: "source", label: "Source line (optional)", placeholder: "Sources: internal memo, Nov 9, 2026 (Reuters)", max: 140 },
    ],
  },
  number: {
    label: "Big number", hint: "One number that tells the story", overVideo: false, defaultSec: 4,
    fields: [
      { key: "number", label: "Number", placeholder: "36", max: 12 },
      { key: "title", label: "Title", placeholder: "One week in November", max: 60 },
      { key: "subtitle", label: "Caption", placeholder: "filings · 2,610 counted · the rest undisclosed", max: 90 },
    ],
  },
  namebar: {
    label: "Name bar", hint: "Lower third over video: a quote and who said it", overVideo: true, defaultSec: 5,
    fields: [
      { key: "title", label: "Main line", placeholder: "Serena: four rounds, two companies, still no offer", max: 80 },
      { key: "subtitle", label: "Second line", placeholder: "Serena Smith · Nov 22, 2026", max: 80 },
    ],
  },
  credit: {
    label: "Credit tag", hint: "Small source label in the corner", overVideo: true, defaultSec: 5,
    fields: [{ key: "title", label: "Credit", placeholder: "@username — Arlington, TX", max: 70 }],
  },
};

export const CARD_PALETTES: { name: string; bg: string; accent: string; text: string }[] = [
  { name: "Deep green", bg: "#0f2b26", accent: "#d9823b", text: "#ffffff" },
  { name: "Midnight", bg: "#0d1022", accent: "#7c5cff", text: "#ffffff" },
  { name: "Charcoal", bg: "#1b1b1f", accent: "#f2c94c", text: "#ffffff" },
  { name: "Newsroom", bg: "#f4f1ea", accent: "#c0392b", text: "#111111" },
];

export function frameSize(orientation: "landscape" | "portrait"): { W: number; H: number } {
  return orientation === "portrait" ? { W: 1080, H: 1920 } : { W: 1920, H: 1080 };
}

const HEX = /^#[0-9a-f]{6}$/i;
export function normalizeCard(raw: unknown): CardSpec | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.template !== "string" || !(o.template in CARD_TEMPLATES)) return null;
  const template = o.template as CardTemplate;
  const fields: Record<string, string> = {};
  const src = (o.fields && typeof o.fields === "object" ? o.fields : {}) as Record<string, unknown>;
  for (const f of CARD_TEMPLATES[template].fields) {
    if (typeof src[f.key] === "string") fields[f.key] = (src[f.key] as string).slice(0, f.max);
  }
  const col = (v: unknown, d: string) => (typeof v === "string" && HEX.test(v) ? v : d);
  return { template, fields, bg: col(o.bg, "#0f2b26"), accent: col(o.accent, "#d9823b"), text: col(o.text, "#ffffff") };
}

/** True when the card has the text it needs to be worth drawing. */
export function cardReady(card: CardSpec): boolean {
  const f = card.fields;
  if (card.template === "number") return !!f.number?.trim();
  if (card.template === "data") return !!f.title?.trim() && !!(f.body1 || f.body2 || f.body3)?.trim();
  return !!f.title?.trim();
}

export function cardName(card: CardSpec): string {
  const label = CARD_TEMPLATES[card.template].label;
  const text = (card.fields.title || card.fields.number || "").trim();
  return `${label}: ${text}`.slice(0, 120);
}

function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Greedy word wrap; returns the lines that fit maxWidth, at most maxLines (last one ellipsised). */
export function wrapLines(ctx: { measureText(t: string): { width: number } }, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width <= maxWidth || !line) line = next;
    else { lines.push(line); line = w; }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1]!;
    while (last && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    kept[maxLines - 1] = `${last.trimEnd()}…`;
    return kept;
  }
  return lines;
}

const FONT = "system-ui, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";

export function drawCard(ctx: CanvasRenderingContext2D, card: CardSpec, W: number, H: number): void {
  const u = Math.min(W, H) / 1080; // 1 unit = 1px on a 1080-short-side frame
  const portrait = H > W;
  const f = card.fields;
  ctx.clearRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";
  const font = (weight: number, px: number) => { ctx.font = `${weight} ${Math.round(px * u)}px ${FONT}`; };

  if (!CARD_TEMPLATES[card.template].overVideo) {
    ctx.fillStyle = card.bg;
    ctx.fillRect(0, 0, W, H);
  }

  if (card.template === "title" || card.template === "number") {
    // Subtle concentric rings for depth.
    ctx.strokeStyle = rgba(card.accent, 0.12);
    ctx.lineWidth = 2 * u;
    const cx = portrait ? W * 0.5 : W * 0.82, cy = portrait ? H * 0.3 : H * 0.5;
    for (let r = 120; r <= 900; r += 110) { ctx.beginPath(); ctx.arc(cx, cy, r * u, 0, Math.PI * 2); ctx.stroke(); }
  }

  if (card.template === "title") {
    ctx.textAlign = "center";
    let y = H / 2 - 40 * u;
    if (f.kicker?.trim()) { font(600, 30); ctx.fillStyle = rgba(card.text, 0.75); ctx.fillText(f.kicker.trim().toUpperCase(), W / 2, y - 120 * u); }
    ctx.fillStyle = card.accent; ctx.fillRect(W / 2 - 60 * u, y - 90 * u, 120 * u, 5 * u);
    font(800, portrait ? 84 : 96); ctx.fillStyle = card.text;
    const titleLines = wrapLines(ctx, (f.title ?? "").toUpperCase(), W * 0.84, 2);
    for (const [i, l] of titleLines.entries()) ctx.fillText(l, W / 2, y + i * 104 * u);
    y += titleLines.length * 104 * u;
    if (f.subtitle?.trim()) { font(600, 44); ctx.fillStyle = card.accent; for (const [i, l] of wrapLines(ctx, f.subtitle.trim(), W * 0.84, 2).entries()) ctx.fillText(l, W / 2, y + 10 * u + i * 56 * u); }
    return;
  }

  if (card.template === "number") {
    ctx.textAlign = portrait ? "center" : "right";
    font(900, portrait ? 520 : 640); ctx.fillStyle = rgba(card.text, 0.85);
    ctx.fillText((f.number ?? "").trim(), portrait ? W / 2 : W - 60 * u, portrait ? H * 0.42 : H * 0.8);
    ctx.textAlign = "center";
    const y = portrait ? H * 0.62 : H * 0.5;
    ctx.fillStyle = card.accent; ctx.fillRect(W / 2 - 60 * u, y - 90 * u, 120 * u, 5 * u);
    font(800, 72); ctx.fillStyle = card.text;
    for (const [i, l] of wrapLines(ctx, (f.title ?? "").toUpperCase(), W * 0.8, 2).entries()) ctx.fillText(l, W / 2, y + i * 84 * u);
    if (f.subtitle?.trim()) { font(600, 38); ctx.fillStyle = card.accent; ctx.fillText(wrapLines(ctx, f.subtitle.trim(), W * 0.84, 1)[0] ?? "", W / 2, y + 120 * u); }
    return;
  }

  if (card.template === "data") {
    const left = 110 * u, maxW = W - 2 * left;
    ctx.textAlign = "left";
    let y = 150 * u;
    font(800, 64); ctx.fillStyle = card.text;
    for (const l of wrapLines(ctx, (f.title ?? "").toUpperCase(), maxW, 2)) { ctx.fillText(l, left, y); y += 76 * u; }
    y += 30 * u;
    for (const i of [1, 2, 3]) {
      const label = f[`label${i}`]?.trim(), body = f[`body${i}`]?.trim();
      if (!label && !body) continue;
      if (label) { font(800, 34); ctx.fillStyle = card.accent; ctx.fillText(label.toUpperCase(), left, y); y += 50 * u; }
      if (body) { font(500, 38); ctx.fillStyle = rgba(card.text, 0.92); for (const l of wrapLines(ctx, body, maxW, 3)) { ctx.fillText(l, left, y); y += 50 * u; } }
      y += 34 * u;
    }
    if (f.source?.trim()) {
      ctx.fillStyle = rgba(card.text, 0.25); ctx.fillRect(left, H - 110 * u, maxW, 2 * u);
      font(500, 26); ctx.fillStyle = rgba(card.text, 0.6);
      ctx.fillText(wrapLines(ctx, f.source.trim(), maxW, 1)[0] ?? "", left, H - 66 * u);
    }
    return;
  }

  if (card.template === "namebar") {
    const left = 70 * u, bottom = H - (portrait ? 330 : 90) * u;
    font(800, 44);
    const main = wrapLines(ctx, f.title ?? "", W * (portrait ? 0.82 : 0.62), 2);
    const mainW = Math.max(...main.map((l) => ctx.measureText(l).width));
    font(500, 30);
    const sub = (f.subtitle ?? "").trim();
    const subW = sub ? ctx.measureText(sub).width : 0;
    const boxW = Math.max(mainW, subW) + 70 * u;
    const boxH = main.length * 56 * u + (sub ? 50 * u : 0) + 40 * u;
    const top = bottom - boxH;
    ctx.fillStyle = rgba(card.bg, 0.9); ctx.fillRect(left, top, boxW, boxH);
    ctx.fillStyle = card.accent; ctx.fillRect(left, top, 10 * u, boxH);
    ctx.textAlign = "left";
    let y = top + 62 * u;
    font(800, 44); ctx.fillStyle = card.text;
    for (const l of main) { ctx.fillText(l, left + 40 * u, y); y += 56 * u; }
    if (sub) { font(500, 30); ctx.fillStyle = rgba(card.text, 0.8); ctx.fillText(sub, left + 40 * u, y); }
    return;
  }

  // credit tag
  font(600, 28);
  const text = wrapLines(ctx, f.title ?? "", W * 0.6, 1)[0] ?? "";
  const w = ctx.measureText(text).width + 36 * u, h = 52 * u, x = 30 * u, y = 30 * u;
  ctx.fillStyle = rgba(card.bg, 0.8); ctx.fillRect(x, y, w, h);
  ctx.fillStyle = card.text; ctx.textAlign = "left"; ctx.fillText(text, x + 18 * u, y + 35 * u);
}

/** Draws the card at output resolution and returns a PNG file ready to upload. */
export async function renderCardFile(card: CardSpec, orientation: "landscape" | "portrait"): Promise<File> {
  const { W, H } = frameSize(orientation);
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser could not draw the card.");
  drawCard(ctx, card, W, H);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Your browser could not save the card image.");
  return new File([blob], `card-${card.template}-${Date.now()}.png`, { type: "image/png" });
}
