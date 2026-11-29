import { useRef, useState, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { useToast } from "@/hooks/use-toast";
import { BadgeCheck, ImageIcon, Loader2, Lock, Plus, Trash2, Type, Upload } from "lucide-react";
import { Link } from "wouter";
import { storageUrl } from "./overlayTypes";

export type WatermarkPosition = "top-left" | "top-right" | "bottom-left" | "bottom-right";
export interface BrandWatermark {
  kind: "text" | "image";
  text?: string;
  objectPath?: string;
  position: WatermarkPosition;
  opacity: number;
  size: number;
}

/** Edge margin as a fraction of the shorter frame side. Matches api-server lib/brandWatermark.ts. */
export const WATERMARK_MARGIN = 0.03;
const STORAGE_KEY = "aibeatsync:brandWatermark";
export const DEFAULT_TEXT_WATERMARK: BrandWatermark = { kind: "text", text: "", position: "bottom-right", opacity: 0.8, size: 0.04 };

const clampNum = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;

/** Restores a watermark from a saved project or the saved default; null when absent or invalid. */
export function normalizeBrandWatermark(raw: unknown): BrandWatermark | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const kind = o.kind === "image" ? "image" : o.kind === "text" ? "text" : null;
  if (!kind) return null;
  const positions: WatermarkPosition[] = ["top-left", "top-right", "bottom-left", "bottom-right"];
  const position = positions.includes(o.position as WatermarkPosition) ? (o.position as WatermarkPosition) : "bottom-right";
  const wm: BrandWatermark = { kind, position, opacity: clampNum(o.opacity, 0.1, 1, 0.8), size: clampNum(o.size, 0.02, 0.2, 0.04) };
  if (kind === "text") {
    const text = typeof o.text === "string" ? o.text.slice(0, 60) : "";
    if (!text.trim()) return null;
    wm.text = text;
  } else {
    if (typeof o.objectPath !== "string" || !o.objectPath) return null;
    wm.objectPath = o.objectPath;
  }
  return wm;
}

/** Exact shape sent to the server (no empty fields), or null when nothing would show. */
export function serializeBrandWatermark(wm: BrandWatermark | null): BrandWatermark | null {
  if (!wm) return null;
  return normalizeBrandWatermark(wm.kind === "text" ? { ...wm, text: wm.text?.trim() } : wm);
}

/** Up to this many marks per video, e.g. a logo top left and the channel name bottom right. */
export const MAX_BRAND_WATERMARKS = 4;

/** Restores a list of watermarks, folding in the single watermark older projects saved. */
export function normalizeBrandWatermarks(list: unknown, legacy?: unknown): BrandWatermark[] {
  const raw = [...(Array.isArray(list) ? list : []), ...(legacy ? [legacy] : [])];
  return raw.map(normalizeBrandWatermark).filter((w): w is BrandWatermark => !!w).slice(0, MAX_BRAND_WATERMARKS);
}

/** The marks that would show, in the exact shape the server expects. */
export function serializeBrandWatermarks(list: (BrandWatermark | null)[]): BrandWatermark[] {
  return list.map(serializeBrandWatermark).filter((w): w is BrandWatermark => !!w).slice(0, MAX_BRAND_WATERMARKS);
}

/** Where a new mark goes: the first free corner, so it does not cover another mark. */
export function nextFreeCorner(list: BrandWatermark[]): WatermarkPosition {
  const used = new Set(list.map((w) => w.position));
  return (["bottom-right", "top-left", "top-right", "bottom-left"] as WatermarkPosition[]).find((p) => !used.has(p)) ?? "bottom-right";
}

export function loadSavedWatermark(): BrandWatermark | null {
  try { return normalizeBrandWatermark(JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "null")); } catch { return null; }
}
function storeSavedWatermark(wm: BrandWatermark | null) {
  try {
    if (wm) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(wm));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch { /* storage unavailable */ }
}

/** Live preview of every mark. Same parent requirements as BrandWatermarkPreview. */
export function BrandWatermarksPreview({ watermarks }: { watermarks: BrandWatermark[] }) {
  return <>{watermarks.map((wm, i) => <BrandWatermarkPreview key={i} watermark={wm} />)}</>;
}

/**
 * Live preview of the watermark. The parent must be `position: relative` with
 * `container-type: size` so sizes follow the frame like the export does.
 */
export function BrandWatermarkPreview({ watermark }: { watermark: BrandWatermark | null }) {
  const wm = serializeBrandWatermark(watermark);
  if (!wm) return null;
  const margin = `${WATERMARK_MARGIN * 100}cqmin`;
  const style: CSSProperties = {
    position: "absolute",
    zIndex: 30,
    pointerEvents: "none",
    opacity: wm.opacity,
    [wm.position.endsWith("right") ? "right" : "left"]: margin,
    [wm.position.startsWith("bottom") ? "bottom" : "top"]: margin,
  };
  if (wm.kind === "image") {
    return <img src={storageUrl(wm.objectPath!)} alt="" style={{ ...style, height: `${wm.size * 100}cqh`, width: "auto" }} data-testid="preview-brand-watermark" />;
  }
  return (
    <span
      style={{ ...style, fontSize: `${wm.size * 100}cqh`, lineHeight: 1, color: "white", textShadow: "2px 2px 0 rgba(0,0,0,0.6)", whiteSpace: "nowrap", fontFamily: "system-ui, sans-serif" }}
      data-testid="preview-brand-watermark"
    >
      {wm.text}
    </span>
  );
}

const POSITIONS: { id: WatermarkPosition; label: string }[] = [
  { id: "top-left", label: "Top left" },
  { id: "top-right", label: "Top right" },
  { id: "bottom-left", label: "Bottom left" },
  { id: "bottom-right", label: "Bottom right" },
];

/** Edits one mark: text or logo, corner, size and opacity. */
function MarkEditor({
  wm, index, onChange, onRemove, uploadFile, usedCorners,
}: {
  wm: BrandWatermark;
  index: number;
  onChange: (wm: BrandWatermark) => void;
  onRemove: () => void;
  uploadFile: (file: File) => Promise<string>;
  usedCorners: Set<WatermarkPosition>;
}) {
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const patch = (p: Partial<BrandWatermark>) => onChange({ ...wm, ...p });

  async function onLogo(file: File) {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      toast({ title: "Use a PNG, JPG or WebP logo", description: "A PNG with a transparent background looks best.", variant: "destructive" });
      return;
    }
    setUploading(true);
    try {
      const objectPath = await uploadFile(file);
      patch({ kind: "image", objectPath, size: wm.kind === "image" ? wm.size : 0.08 });
    } catch (err) {
      toast({ title: "Logo not uploaded", description: err instanceof Error ? err.message : "Upload failed", variant: "destructive" });
    } finally {
      setUploading(false);
    }
  }

  const t = (id: string) => `${id}-${index}`;
  return (
    <div className="space-y-3 rounded-lg border border-border/50 bg-background/40 p-3" data-testid={t("watermark-item")}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-muted-foreground">Mark {index + 1}</span>
        <Button type="button" size="sm" variant={wm.kind === "text" ? "default" : "outline"} onClick={() => patch({ kind: "text", size: wm.kind === "text" ? wm.size : 0.04 })} data-testid={t("button-watermark-text")}>
          <Type className="mr-1 h-3.5 w-3.5" /> Text
        </Button>
        <Button type="button" size="sm" variant={wm.kind === "image" ? "default" : "outline"} onClick={() => (wm.objectPath ? patch({ kind: "image", size: wm.kind === "image" ? wm.size : 0.08 }) : fileRef.current?.click())} disabled={uploading} data-testid={t("button-watermark-logo")}>
          {uploading ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <ImageIcon className="mr-1 h-3.5 w-3.5" />} Logo
        </Button>
        {wm.kind === "image" && (
          <Button type="button" size="sm" variant="ghost" onClick={() => fileRef.current?.click()} disabled={uploading} data-testid={t("button-watermark-replace-logo")}>
            <Upload className="mr-1 h-3.5 w-3.5" /> Replace logo
          </Button>
        )}
        <Button type="button" size="sm" variant="ghost" className="ml-auto text-muted-foreground" onClick={onRemove} aria-label={`Remove mark ${index + 1}`} data-testid={t("button-watermark-remove")}>
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void onLogo(f); }} data-testid={t("input-watermark-logo")} />
      </div>

      {wm.kind === "text" && (
        <Input value={wm.text ?? ""} maxLength={60} placeholder="Your channel name, e.g. StrangeOrTrue" onChange={(e) => patch({ text: e.target.value })} data-testid={t("input-watermark-text")} />
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label={`Mark ${index + 1} position`}>
        {POSITIONS.map((p) => (
          <Button key={p.id} type="button" size="sm" variant={wm.position === p.id ? "default" : "outline"} role="radio" aria-checked={wm.position === p.id}
            onClick={() => patch({ position: p.id })} data-testid={t(`button-watermark-${p.id}`)}>
            {p.label}{wm.position !== p.id && usedCorners.has(p.id) ? " ·" : ""}
          </Button>
        ))}
      </div>

      <div>
        <div className="mb-1 text-xs text-muted-foreground">Size · {Math.round(wm.size * 100)}% of the frame height</div>
        <Slider min={0.02} max={0.2} step={0.005} value={[wm.size]} onValueChange={(v) => patch({ size: v[0]! })} aria-label={`Mark ${index + 1} size`} />
      </div>
      <div>
        <div className="mb-1 text-xs text-muted-foreground">Opacity · {Math.round(wm.opacity * 100)}%</div>
        <Slider min={0.1} max={1} step={0.05} value={[wm.opacity]} onValueChange={(v) => patch({ opacity: v[0]! })} aria-label={`Mark ${index + 1} opacity`} />
      </div>
      {!serializeBrandWatermark(wm) && (
        <p className="text-[11px] text-amber-300">{wm.kind === "text" ? "Type the text to show this mark." : "Upload a logo to show this mark."}</p>
      )}
    </div>
  );
}

export function BrandWatermarkPanel({
  watermarks, setWatermarks, uploadFile, saved = [], onSaveDefault, locked = false,
}: {
  watermarks: BrandWatermark[];
  setWatermarks: (list: BrandWatermark[]) => void;
  uploadFile: (file: File) => Promise<string>;
  /** The marks saved in the creator's brand kit. */
  saved?: BrandWatermark[];
  /** Saves the marks to the creator's brand kit (their account). */
  onSaveDefault?: (list: BrandWatermark[]) => Promise<void>;
  /** Free trial accounts see what the feature does and where to get it. */
  locked?: boolean;
}) {
  const { toast } = useToast();
  const on = watermarks.length > 0;

  if (locked) {
    return (
      <section className="mb-4 rounded-xl border border-border/60 bg-secondary/20 p-4" data-testid="panel-brand-watermark-locked">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><Lock className="h-4 w-4 text-primary" /> Your watermark and brand kit</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Stamp your channel name and logo on every video, and save your colours and narrator voice to your account.
          Included with any plan or credit pack.
        </p>
        <Button asChild size="sm" className="mt-3" data-testid="button-brand-kit-unlock">
          <Link href="/pricing">See plans and credit packs</Link>
        </Button>
      </section>
    );
  }

  const current = serializeBrandWatermarks(watermarks);
  const savedMatches = saved.length > 0 && JSON.stringify(saved) === JSON.stringify(current);
  const update = (i: number, wm: BrandWatermark) => setWatermarks(watermarks.map((w, j) => (j === i ? wm : w)));
  const remove = (i: number) => setWatermarks(watermarks.filter((_, j) => j !== i));
  const add = () => setWatermarks([...watermarks, { ...DEFAULT_TEXT_WATERMARK, position: nextFreeCorner(watermarks) }]);

  return (
    <section className="mb-4 rounded-xl border border-border/60 bg-secondary/20 p-4" data-testid="panel-brand-watermark">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><BadgeCheck className="h-4 w-4 text-primary" /> Your watermarks</h3>
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={on}
            onChange={(e) => setWatermarks(e.target.checked ? (saved.length ? saved : [DEFAULT_TEXT_WATERMARK]) : [])}
            data-testid="checkbox-brand-watermark"
          />
          Show on every frame
        </label>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Stamp your logo, channel name or both on the whole video, each in its own corner. Up to {MAX_BRAND_WATERMARKS} marks.
      </p>

      {on && (
        <div className="mt-3 space-y-3">
          {watermarks.map((wm, i) => (
            <MarkEditor key={i} wm={wm} index={i} onChange={(w) => update(i, w)} onRemove={() => remove(i)} uploadFile={uploadFile}
              usedCorners={new Set(watermarks.filter((_, j) => j !== i).map((w) => w.position))} />
          ))}
          {watermarks.length < MAX_BRAND_WATERMARKS && (
            <Button type="button" size="sm" variant="outline" onClick={add} data-testid="button-watermark-add">
              <Plus className="mr-1 h-3.5 w-3.5" /> Add another mark
            </Button>
          )}

          <div className="flex flex-wrap items-center gap-2 border-t border-border/40 pt-3">
            <Button
              type="button" size="sm" variant="outline"
              disabled={current.length === 0 || savedMatches}
              onClick={() => {
                if (!current.length) return;
                storeSavedWatermark(current[0]!);
                (onSaveDefault ? onSaveDefault(current) : Promise.resolve())
                  .then(() => toast({ title: "Watermarks saved to your brand kit", description: "New projects start with them, and they're one click in any project." }))
                  .catch((err: unknown) => toast({ title: "Watermarks not saved", description: err instanceof Error ? err.message : "Try again.", variant: "destructive" }));
              }}
              data-testid="button-save-default-watermark"
            >
              {savedMatches ? "Saved as my watermarks" : "Save as my watermarks"}
            </Button>
            {saved.length > 0 && !savedMatches && (
              <Button type="button" size="sm" variant="ghost" onClick={() => setWatermarks(saved)} data-testid="button-use-saved-watermark">Use my saved watermarks</Button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
