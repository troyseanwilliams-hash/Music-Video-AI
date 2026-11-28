import { writeFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * A creator's own watermark (channel name or logo), stamped on every frame of
 * a Creator Studio export. Separate from the free-tier "Made with AIBeatSync"
 * mark. Keep in sync with the copy in artifacts/worker and with the preview in
 * beatvision components/montage/BrandWatermarkPanel.tsx.
 */
export type WatermarkPosition = "top-left" | "top-right" | "bottom-left" | "bottom-right";
export interface BrandWatermark {
  kind: "text" | "image";
  /** Text watermark, e.g. "StrangeOrTrue". */
  text?: string;
  /** Logo image for kind "image". */
  objectPath?: string;
  position: WatermarkPosition;
  /** 0.1..1 */
  opacity: number;
  /** Height as a fraction of the frame height: text cap height or logo height. 0.02..0.2 */
  size: number;
}
export interface BrandWatermarkInput extends BrandWatermark {
  logoBuffer?: Buffer;
  logoExt?: string;
}

/** Edge margin as a fraction of the shorter frame side (matches the preview). */
export const WATERMARK_MARGIN = 0.03;

export function watermarkOffsets(position: WatermarkPosition, W: number, H: number): { x: string; y: string } {
  const m = Math.round(Math.min(W, H) * WATERMARK_MARGIN);
  const right = position.endsWith("right");
  const bottom = position.startsWith("bottom");
  // Expressions work for both drawtext (text_w/text_h) and overlay (overlay_w/overlay_h) via the
  // caller-supplied item size names.
  return { x: right ? `RIGHT-${m}` : String(m), y: bottom ? `BOTTOM-${m}` : String(m) };
}

/** Builds the ffmpeg filter graph that stamps the watermark on input [0:v]. */
export function brandWatermarkGraph(wm: BrandWatermark, W: number, H: number, textFile: string): string {
  const opacity = Math.min(1, Math.max(0.1, wm.opacity));
  const px = Math.max(8, Math.round(Math.min(0.2, Math.max(0.02, wm.size)) * H));
  const { x, y } = watermarkOffsets(wm.position, W, H);
  if (wm.kind === "image") {
    const ox = x.replace("RIGHT", "main_w-overlay_w");
    const oy = y.replace("BOTTOM", "main_h-overlay_h");
    return `[1:v]scale=-2:${px},format=rgba,colorchannelmixer=aa=${opacity.toFixed(3)}[wm];[0:v][wm]overlay=x=${ox}:y=${oy}:format=auto[out]`;
  }
  const tx = x.replace("RIGHT", "w-text_w");
  const ty = y.replace("BOTTOM", "h-text_h");
  const path = textFile.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
  return `[0:v]drawtext=textfile='${path}':expansion=none:fontcolor=white@${opacity.toFixed(3)}:fontsize=${px}:` +
    `shadowcolor=black@${(opacity * 0.6).toFixed(3)}:shadowx=2:shadowy=2:x=${tx}:y=${ty}[out]`;
}

export function isRenderableWatermark(wm: BrandWatermarkInput | null | undefined): wm is BrandWatermarkInput {
  if (!wm) return false;
  if (wm.kind === "text") return !!wm.text?.trim();
  return !!wm.logoBuffer?.length;
}

/** Re-encodes the video with the creator's watermark. Audio is copied untouched. */
export async function renderBrandWatermark(options: {
  current: string; dir: string; width: number; height: number;
  watermark: BrandWatermarkInput;
  run: (args: string[]) => Promise<void>;
}): Promise<string> {
  const { current, dir, width: W, height: H, watermark: wm, run } = options;
  if (!isRenderableWatermark(wm)) return current;
  const textFile = join(dir, "brand-watermark.txt");
  const args = ["-y", "-i", current];
  if (wm.kind === "image") {
    const ext = wm.logoExt && /^[a-z0-9]{1,5}$/i.test(wm.logoExt) ? wm.logoExt : "png";
    const logo = join(dir, `brand-logo.${ext}`);
    await writeFile(logo, wm.logoBuffer!);
    args.push("-i", logo);
  } else {
    await writeFile(textFile, wm.text!.trim().slice(0, 60));
  }
  const output = join(dir, "with-brand-watermark.mp4");
  args.push(
    "-filter_complex", brandWatermarkGraph(wm, W, H, textFile),
    "-map", "[out]", "-map", "0:a?",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-threads", "2",
    "-c:a", "copy", "-movflags", "+faststart", output,
  );
  await run(args);
  return output;
}
