import { useCallback, useEffect, useState } from "react";
import { normalizeBrandWatermark, loadSavedWatermark, type BrandWatermark } from "./BrandWatermarkPanel";

/** A creator's saved brand: watermark, card colours and default narrator voice. */
export interface BrandKit {
  watermark?: BrandWatermark | null;
  colors?: { bg: string; accent: string; text: string } | null;
  voiceId?: string | null;
}

const HEX = /^#[0-9a-f]{6}$/i;
export function normalizeBrandKit(raw: unknown): BrandKit {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const c = o.colors as Record<string, unknown> | null | undefined;
  return {
    watermark: normalizeBrandWatermark(o.watermark),
    colors: c && HEX.test(String(c.bg)) && HEX.test(String(c.accent)) && HEX.test(String(c.text))
      ? { bg: String(c.bg), accent: String(c.accent), text: String(c.text) } : null,
    voiceId: typeof o.voiceId === "string" && o.voiceId ? o.voiceId : null,
  };
}

/** Loads the signed-in creator's brand kit and saves parts of it to their account. */
export function useBrandKit(enabled: boolean) {
  const [kit, setKit] = useState<BrandKit | null>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    fetch("/api/brand-kit", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!alive) return;
        const k = normalizeBrandKit(data?.brandKit);
        // One-time carry-over of a watermark saved in this browser before brand kits existed.
        if (!k.watermark) k.watermark = loadSavedWatermark();
        setKit(k);
      })
      .catch(() => { if (alive) setKit({}); })
      .finally(() => { if (alive) setLoaded(true); });
    return () => { alive = false; };
  }, [enabled]);

  const save = useCallback(async (part: BrandKit) => {
    const r = await fetch("/api/brand-kit", {
      method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(part),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data?.error || "Could not save your brand kit.");
    setKit(normalizeBrandKit(data.brandKit));
  }, []);

  return { kit, loaded, save };
}
