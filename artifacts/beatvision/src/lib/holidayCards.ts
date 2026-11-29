// Holiday video cards: theme looks and the card artwork drawn on a canvas.
// Theme ids, the trial theme and limits mirror api-server lib/holidayCards.ts.
// Besides the holidays there are birthday and Valentine's Day cards.

export type HolidayTheme = "classic" | "winter" | "hanukkah" | "newyear" | "cozy" | "birthday" | "valentine";
export const TRIAL_HOLIDAY_THEME: HolidayTheme = "classic";

export interface HolidayLook {
  label: string;
  /** Background gradient, top to bottom. */
  bg: [string, string];
  accent: string;
  text: string;
  headline: string;
  closing: string;
  /** Decoration drawn across the card. */
  sparkle: "snow" | "stars" | "lights" | "confetti" | "hearts";
}

export const HOLIDAY_LOOKS: Record<HolidayTheme, HolidayLook> = {
  classic: { label: "Classic Christmas", bg: ["#7a1020", "#2a0509"], accent: "#e8c46a", text: "#fff8ec", headline: "Merry Christmas", closing: "Wishing you joy and peace", sparkle: "snow" },
  winter: { label: "Winter Wonderland", bg: ["#1d4f7a", "#071a2c"], accent: "#bfe3ff", text: "#ffffff", headline: "Happy Holidays", closing: "Stay warm this winter", sparkle: "snow" },
  hanukkah: { label: "Happy Hanukkah", bg: ["#16357a", "#060f2b"], accent: "#d9dde8", text: "#ffffff", headline: "Happy Hanukkah", closing: "Wishing you light and love", sparkle: "stars" },
  newyear: { label: "Happy New Year", bg: ["#1a1a1a", "#000000"], accent: "#e3b94c", text: "#ffffff", headline: "Happy New Year", closing: "Here's to a wonderful year", sparkle: "stars" },
  cozy: { label: "Season's Greetings", bg: ["#3b2416", "#140b06"], accent: "#f0a35a", text: "#fff3e4", headline: "Season's Greetings", closing: "Warm wishes to you and yours", sparkle: "lights" },
  birthday: { label: "Happy Birthday", bg: ["#5b2a86", "#1c0b33"], accent: "#ffd23f", text: "#ffffff", headline: "Happy Birthday", closing: "Here's to many more", sparkle: "confetti" },
  valentine: { label: "Valentine's Day", bg: ["#b3123f", "#3d0414"], accent: "#ffc2d1", text: "#fff5f7", headline: "Happy Valentine's Day", closing: "All my love, always", sparkle: "hearts" },
};
export const HOLIDAY_THEME_IDS = Object.keys(HOLIDAY_LOOKS) as HolidayTheme[];

export const HOLIDAY_MESSAGE_MIN = 40;
export const HOLIDAY_MESSAGE_MAX = 600;
export const HOLIDAY_MAX_PHOTOS = 12;
export const INTRO_SEC = 4;
export const OUTRO_SEC = 5;
export const MIN_PHOTO_SEC = 2.5;
export const VOICE_START_SEC = 1;

/**
 * Card timing. The voice starts a second in; photos share the time between the
 * title and closing cards, and the video runs long enough for the whole voice.
 */
export function holidayTimeline(photoCount: number, voiceSec: number) {
  const n = Math.max(1, photoCount);
  const minTotal = INTRO_SEC + OUTRO_SEC + n * 3;
  const total = Math.max(minTotal, voiceSec > 0 ? VOICE_START_SEC + voiceSec + 2 : 0);
  const photoSec = Math.max(MIN_PHOTO_SEC, Math.round(((total - INTRO_SEC - OUTRO_SEC) / n) * 100) / 100);
  return { photoSec, total: INTRO_SEC + OUTRO_SEC + photoSec * n };
}

export const holidayFrame = (portrait: boolean) => (portrait ? { W: 1080, H: 1920 } : { W: 1920, H: 1080 });

// Deterministic sparkle positions so the same card always looks the same.
function seeded(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/** Sets the largest font (from start down) that fits the text in maxW. */
function fitFont(ctx: CanvasRenderingContext2D, text: string, style: string, family: string, start: number, maxW: number) {
  let size = start;
  ctx.font = `${style} ${size}px ${family}`;
  while (size > 14 && ctx.measureText(text).width > maxW) {
    size -= 2;
    ctx.font = `${style} ${size}px ${family}`;
  }
  return size;
}

/** Draws the title (kind "intro") or closing card for a theme. */
export function drawHolidayCard(
  ctx: CanvasRenderingContext2D, theme: HolidayTheme, kind: "intro" | "outro",
  lines: { headline: string; sub: string }, W: number, H: number,
) {
  const look = HOLIDAY_LOOKS[theme];
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, look.bg[0]);
  g.addColorStop(1, look.bg[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  const rand = seeded(kind === "intro" ? 7 : 13);
  const unit = Math.min(W, H);
  for (let i = 0; i < 90; i++) {
    const x = rand() * W, y = rand() * H, r = (0.002 + rand() * 0.006) * unit;
    ctx.globalAlpha = 0.25 + rand() * 0.55;
    ctx.fillStyle = look.sparkle === "lights" ? [look.accent, "#ff6b5a", "#7ee08a", "#ffd76a"][i % 4]!
      : look.sparkle === "confetti" ? ["#ffd23f", "#ff5d8f", "#3ec1d3", "#7ee08a", "#ffffff"][i % 5]!
      : look.sparkle === "hearts" ? (i % 3 ? "#ffc2d1" : "#ffffff")
      : "#ffffff";
    ctx.beginPath();
    if (look.sparkle === "confetti") {
      // Little tilted paper strips.
      const a = rand() * Math.PI, w = r * 2.6, h = r * 1.1;
      const c = Math.cos(a), s = Math.sin(a);
      ctx.moveTo(x - c * w + s * h, y - s * w - c * h);
      ctx.lineTo(x + c * w + s * h, y + s * w - c * h);
      ctx.lineTo(x + c * w - s * h, y + s * w + c * h);
      ctx.lineTo(x - c * w - s * h, y - s * w + c * h);
      ctx.closePath();
    } else if (look.sparkle === "hearts") {
      const k = r * 1.4;
      ctx.moveTo(x, y + k);
      ctx.bezierCurveTo(x - k * 1.6, y - k * 0.2, x - k * 0.7, y - k * 1.5, x, y - k * 0.6);
      ctx.bezierCurveTo(x + k * 0.7, y - k * 1.5, x + k * 1.6, y - k * 0.2, x, y + k);
      ctx.closePath();
    } else if (look.sparkle === "stars") {
      for (let p = 0; p < 8; p++) {
        const a = (p * Math.PI) / 4, rr = p % 2 ? r * 0.4 : r * 1.6;
        ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
    } else {
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Thin frame in the accent colour.
  const m = unit * 0.045;
  ctx.strokeStyle = look.accent;
  ctx.lineWidth = Math.max(2, unit * 0.004);
  ctx.strokeRect(m, m, W - m * 2, H - m * 2);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const maxW = W - m * 4;
  const serif = "Georgia, 'Times New Roman', serif";
  ctx.fillStyle = look.text;
  fitFont(ctx, lines.headline, "bold", serif, Math.round(unit * 0.12), maxW);
  ctx.fillText(lines.headline, W / 2, H * 0.45);
  // Accent rule between the lines.
  ctx.fillStyle = look.accent;
  ctx.fillRect(W / 2 - unit * 0.08, H * 0.45 + unit * 0.09, unit * 0.16, Math.max(2, unit * 0.004));
  if (lines.sub.trim()) {
    ctx.fillStyle = look.accent;
    fitFont(ctx, lines.sub, "italic", serif, Math.round(unit * 0.055), maxW);
    ctx.fillText(lines.sub, W / 2, H * 0.45 + unit * 0.17);
  }
}

export async function renderHolidayCardFile(
  theme: HolidayTheme, kind: "intro" | "outro", lines: { headline: string; sub: string }, portrait: boolean,
): Promise<File> {
  const { W, H } = holidayFrame(portrait);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser could not draw the card.");
  drawHolidayCard(ctx, theme, kind, lines, W, H);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Your browser could not save the card.");
  return new File([blob], `holiday-${kind}.png`, { type: "image/png" });
}
