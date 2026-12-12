// Holiday video cards: theme looks and the card artwork drawn on a canvas.
// Theme ids, the trial theme and limits mirror api-server lib/holidayCards.ts.
// Besides the holidays there are birthday and Valentine's Day cards.

export type HolidayTheme = "classic" | "winter" | "hanukkah" | "newyear" | "cozy" | "birthday" | "valentine" | "thankyou";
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
  thankyou: { label: "Thank You", bg: ["#6b3410", "#241105"], accent: "#f5c66b", text: "#fff7ea", headline: "Thank You", closing: "With gratitude", sparkle: "lights" },
};
export const HOLIDAY_THEME_IDS = Object.keys(HOLIDAY_LOOKS) as HolidayTheme[];

export const HOLIDAY_MESSAGE_MIN = 40;
/** Credits per card after the first, for accounts without a plan or credit pack (mirrors api-server). */
export const HOLIDAY_CARD_CREDITS = 10;
/** Credits for the AI voice reading a message (11 per 1,000 characters; messages max out at 600). */
export const HOLIDAY_AI_VOICE_CREDITS = 11;
/** Credits for using your own recorded voice (mirrors api-server lib/holidayCards.ts). */
export const HOLIDAY_RECORDED_VOICE_CREDITS = 5;
/** Credits for a ready-made message already recorded in a voice that suits it (mirrors api-server lib/holidayPresetVoices.ts). */
export const HOLIDAY_PRESET_VOICE_CREDITS = 0;
export const HOLIDAY_ALTERNATE_PRESET_VOICE_CREDITS = 5;
export const DEFAULT_PRESET_VOICE_KEY = "female" as const;
export function holidayPresetVoiceCredits(key: "female" | "male"): number {
  return key === DEFAULT_PRESET_VOICE_KEY ? HOLIDAY_PRESET_VOICE_CREDITS : HOLIDAY_ALTERNATE_PRESET_VOICE_CREDITS;
}
/** Longest voice recording, in seconds. */
export const HOLIDAY_RECORDING_MAX_SEC = 90;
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

/** Background styles a card can use; each takes its colours from the theme. */
export type CardBackground = "glow" | "bokeh" | "plaid" | "night" | "photo" | "fireside";
export const CARD_BACKGROUNDS: { id: CardBackground; label: string }[] = [
  { id: "glow", label: "Classic glow" },
  { id: "bokeh", label: "Bokeh lights" },
  { id: "plaid", label: "Plaid" },
  { id: "night", label: "Snowy night" },
  { id: "photo", label: "Your photo" },
  { id: "fireside", label: "Fireside" },
];

function sparkleColor(look: HolidayLook, i: number): string {
  return look.sparkle === "lights" ? [look.accent, "#ff6b5a", "#7ee08a", "#ffd76a"][i % 4]!
    : look.sparkle === "confetti" ? ["#ffd23f", "#ff5d8f", "#3ec1d3", "#7ee08a", "#ffffff"][i % 5]!
    : look.sparkle === "hearts" ? (i % 3 ? "#ffc2d1" : "#ffffff")
    : "#ffffff";
}

function drawSparkles(ctx: CanvasRenderingContext2D, look: HolidayLook, rand: () => number, W: number, H: number, count: number) {
  const unit = Math.min(W, H);
  for (let i = 0; i < count; i++) {
    const x = rand() * W, y = rand() * H, r = (0.002 + rand() * 0.006) * unit;
    ctx.globalAlpha = 0.25 + rand() * 0.55;
    ctx.fillStyle = sparkleColor(look, i);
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
}

function fillGradient(ctx: CanvasRenderingContext2D, top: string, bottom: string, W: number, H: number) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

function drawBackground(
  ctx: CanvasRenderingContext2D, look: HolidayLook, bg: CardBackground, kind: "intro" | "outro",
  W: number, H: number, photo?: CanvasImageSource | null,
) {
  const rand = seeded(kind === "intro" ? 7 : 13);
  const unit = Math.min(W, H);
  if (bg === "bokeh") {
    fillGradient(ctx, look.bg[1], "#05030a", W, H);
    // Big soft out-of-focus lights.
    for (let i = 0; i < 34; i++) {
      const x = rand() * W, y = rand() * H, r = (0.04 + rand() * 0.12) * unit;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const c = i % 3 === 0 ? look.accent : sparkleColor(look, i);
      g.addColorStop(0, c);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalAlpha = 0.18 + rand() * 0.3;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (bg === "plaid") {
    ctx.fillStyle = look.bg[1];
    ctx.fillRect(0, 0, W, H);
    const band = unit * 0.16;
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = look.bg[0];
    for (let x = -band / 2; x < W; x += band * 2) ctx.fillRect(x, 0, band, H);
    for (let y = -band / 2; y < H; y += band * 2) ctx.fillRect(0, y, W, band);
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = look.accent;
    const line = Math.max(2, unit * 0.006);
    for (let x = band / 2; x < W; x += band * 2) ctx.fillRect(x - line / 2, 0, line, H);
    for (let y = band / 2; y < H; y += band * 2) ctx.fillRect(0, y - line / 2, W, line);
    ctx.globalAlpha = 1;
  } else if (bg === "night") {
    fillGradient(ctx, "#0b1530", look.bg[1], W, H);
    // Stars, a moon and snowy hills.
    for (let i = 0; i < 120; i++) {
      ctx.globalAlpha = 0.3 + rand() * 0.6;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(rand() * W, rand() * H * 0.6, (0.001 + rand() * 0.003) * unit, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 0.9;
    const moon = ctx.createRadialGradient(W * 0.78, H * 0.16, 0, W * 0.78, H * 0.16, unit * 0.16);
    moon.addColorStop(0, "#fffbe8");
    moon.addColorStop(0.45, "#fff3c4");
    moon.addColorStop(0.5, "rgba(255,243,196,0.25)");
    moon.addColorStop(1, "rgba(255,243,196,0)");
    ctx.fillStyle = moon;
    ctx.beginPath();
    ctx.arc(W * 0.78, H * 0.16, unit * 0.16, 0, Math.PI * 2);
    ctx.fill();
    const hills: [number, string][] = [[0.78, "#c9d6ea"], [0.86, "#e4ecf7"], [0.93, "#ffffff"]];
    for (const [level, color] of hills) {
      ctx.globalAlpha = 1;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, H);
      const bumps = 4;
      ctx.lineTo(0, H * level);
      for (let b = 0; b < bumps; b++) {
        const x0 = (W / bumps) * b, x1 = (W / bumps) * (b + 1);
        ctx.quadraticCurveTo((x0 + x1) / 2, H * level - unit * (0.04 + rand() * 0.06), x1, H * level);
      }
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();
    }
    // Falling snow.
    for (let i = 0; i < 80; i++) {
      ctx.globalAlpha = 0.5 + rand() * 0.5;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(rand() * W, rand() * H, (0.002 + rand() * 0.005) * unit, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (bg === "fireside") {
    fillGradient(ctx, look.bg[0], look.bg[1], W, H);
    // A warm hearth glow low in the frame, in the theme's accent colour.
    const gx = W / 2, gy = H * 1.02, gr = unit * 0.95;
    const glow = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
    glow.addColorStop(0, look.accent);
    glow.addColorStop(0.35, "#ff8a3c");
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    // Embers drifting up.
    for (let i = 0; i < 70; i++) {
      const x = rand() * W, y = H * 0.35 + rand() * H * 0.65, r = (0.002 + rand() * 0.005) * unit;
      ctx.globalAlpha = 0.25 + rand() * 0.6;
      ctx.fillStyle = ["#ffd76a", "#ff8a3c", look.accent][i % 3]!;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (bg === "photo" && photo) {
    // Cover-fit the photo, blurred by drawing it tiny and scaling it back up.
    const iw = (photo as { width: number }).width || 1, ih = (photo as { height: number }).height || 1;
    const small = document.createElement("canvas");
    small.width = Math.max(8, Math.round(W / 28));
    small.height = Math.max(8, Math.round(H / 28));
    const sctx = small.getContext("2d");
    if (sctx) {
      const scale = Math.max(small.width / iw, small.height / ih);
      sctx.drawImage(photo, (small.width - iw * scale) / 2, (small.height - ih * scale) / 2, iw * scale, ih * scale);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(small, 0, 0, W, H);
    }
    ctx.globalAlpha = 0.55;
    fillGradient(ctx, look.bg[0], look.bg[1], W, H);
    ctx.globalAlpha = 1;
    drawSparkles(ctx, look, rand, W, H, 50);
  } else {
    fillGradient(ctx, look.bg[0], look.bg[1], W, H);
    drawSparkles(ctx, look, rand, W, H, 90);
  }

  // Busy backgrounds get a soft panel behind the words so they stay readable.
  if (bg === "bokeh" || bg === "plaid" || bg === "photo") {
    const pw = W * 0.84, ph = unit * 0.42, px = (W - pw) / 2, py = H * 0.45 - unit * 0.15;
    ctx.globalAlpha = bg === "plaid" ? 0.78 : 0.55;
    ctx.fillStyle = look.bg[1];
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") ctx.roundRect(px, py, pw, ph, unit * 0.04);
    else ctx.rect(px, py, pw, ph);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

/** Draws the title (kind "intro") or closing card for a theme and background. */
export function drawHolidayCard(
  ctx: CanvasRenderingContext2D, theme: HolidayTheme, kind: "intro" | "outro",
  lines: { headline: string; sub: string; site?: boolean }, W: number, H: number,
  bg: CardBackground = "glow", photo?: CanvasImageSource | null,
) {
  const look = HOLIDAY_LOOKS[theme];
  const unit = Math.min(W, H);
  drawBackground(ctx, look, bg, kind, W, H, photo);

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
  // Cards made without a plan: a small site name on the final card only.
  if (lines.site) {
    ctx.save();
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = look.text;
    ctx.font = `${Math.round(unit * 0.03)}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
    ctx.fillText("aibeatsync.com", W / 2, H - m - unit * 0.05);
    ctx.restore();
  }
}

export async function renderHolidayCardFile(
  theme: HolidayTheme, kind: "intro" | "outro", lines: { headline: string; sub: string; site?: boolean }, portrait: boolean,
  bg: CardBackground = "glow", photo?: CanvasImageSource | null,
): Promise<File> {
  const { W, H } = holidayFrame(portrait);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser could not draw the card.");
  drawHolidayCard(ctx, theme, kind, lines, W, H, bg, photo);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Your browser could not save the card.");
  return new File([blob], `holiday-${kind}.png`, { type: "image/png" });
}
