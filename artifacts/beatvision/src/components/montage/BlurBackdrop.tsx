import { useEffect, useRef, type RefObject } from "react";

/**
 * Preview of the split-layout backdrop: a soft, darkened blur of whatever the
 * main preview is showing, filling the stage (the export does the same with
 * ffmpeg). Redrawn a few times a second; pixels are never read back.
 */
export function BlurBackdrop({ videoRef, photoRef }: { videoRef: RefObject<HTMLVideoElement | null>; photoRef: RefObject<HTMLImageElement | null> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const draw = () => {
      const c = canvasRef.current;
      const ctx = c?.getContext("2d");
      if (!c || !ctx) return;
      const photo = photoRef.current;
      const video = videoRef.current;
      const usePhoto = !!photo && photo.style.display !== "none" && photo.complete && photo.naturalWidth > 0;
      const src: HTMLImageElement | HTMLVideoElement | null = usePhoto ? photo : video && video.readyState >= 2 ? video : null;
      if (!src) return;
      const sw = src instanceof HTMLVideoElement ? src.videoWidth : src.naturalWidth;
      const sh = src instanceof HTMLVideoElement ? src.videoHeight : src.naturalHeight;
      if (!sw || !sh) return;
      const cw = Math.max(16, Math.round(c.clientWidth / 6));
      const ch = Math.max(16, Math.round(c.clientHeight / 6));
      if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
      const scale = Math.max(cw / sw, ch / sh);
      const dw = sw * scale;
      const dh = sh * scale;
      try { ctx.drawImage(src, (cw - dw) / 2, (ch - dh) / 2, dw, dh); } catch { /* not ready */ }
    };
    draw();
    const id = window.setInterval(draw, 200);
    return () => window.clearInterval(id);
  }, [videoRef, photoRef]);
  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
      style={{ filter: "blur(6px) brightness(0.85) saturate(0.85)", transform: "scale(1.06)" }}
      data-testid="preview-blur-backdrop"
    />
  );
}
