import { useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { LayoutTemplate, Loader2 } from "lucide-react";
import {
  CARD_PALETTES, CARD_TEMPLATES, cardName, cardReady, drawCard, frameSize, renderCardFile,
  type CardSpec, type CardTemplate,
} from "./cards";
import { clamp, MAX_OVERLAYS, MAX_TIMELINE_SEC, overlayId, type VideoOverlay } from "./overlayTypes";

export const DEFAULT_CARD_COLORS = { bg: CARD_PALETTES[0]!.bg, accent: CARD_PALETTES[0]!.accent, text: CARD_PALETTES[0]!.text };

function emptyCard(template: CardTemplate, colors: { bg: string; accent: string; text: string }): CardSpec {
  return { template, fields: {}, ...colors };
}

export function CardPanel({
  overlays, setOverlays, selectedId, setSelectedId, playheadSec, totalDuration, orientation, uploadFile, brandColors, onSaveBrandColors,
}: {
  overlays: VideoOverlay[];
  setOverlays: Dispatch<SetStateAction<VideoOverlay[]>>;
  selectedId: string | null;
  setSelectedId: (id: string | null) => void;
  playheadSec: number;
  totalDuration: number;
  orientation: "landscape" | "portrait";
  uploadFile: (file: File) => Promise<string>;
  /** The creator's brand colours, used for new cards when set. */
  brandColors?: { bg: string; accent: string; text: string } | null;
  /** Saves colours to the creator's brand kit. */
  onSaveBrandColors?: (colors: { bg: string; accent: string; text: string }) => Promise<void>;
}) {
  const { toast } = useToast();
  const selected = overlays.find((o) => o.id === selectedId && o.card);
  const [card, setCard] = useState<CardSpec>(() => emptyCard("title", brandColors ?? DEFAULT_CARD_COLORS));
  const [seconds, setSeconds] = useState(String(CARD_TEMPLATES.title.defaultSec));
  const [busy, setBusy] = useState(false);
  const previewRef = useRef<HTMLCanvasElement>(null);
  // Brand colours arrive after the kit loads; use them for a fresh card.
  useEffect(() => {
    if (brandColors && !selected) setCard((c) => (Object.keys(c.fields).length ? c : { ...c, ...brandColors }));
  }, [brandColors?.bg, brandColors?.accent, brandColors?.text]); // eslint-disable-line react-hooks/exhaustive-deps

  // Selecting a card on the timeline loads it here for editing.
  useEffect(() => {
    if (selected?.card) {
      setCard(selected.card);
      setSeconds(String(Math.round(selected.durationSec * 10) / 10));
    }
  }, [selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live preview, drawn small with the same code as the export.
  useEffect(() => {
    const c = previewRef.current;
    if (!c) return;
    const { W, H } = frameSize(orientation);
    const scale = 360 / Math.max(W, H);
    c.width = Math.round(W * scale); c.height = Math.round(H * scale);
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.save();
    ctx.clearRect(0, 0, c.width, c.height);
    if (CARD_TEMPLATES[card.template].overVideo) {
      // Checkerboard-free stand-in for "your video here".
      ctx.fillStyle = "#3a3a46"; ctx.fillRect(0, 0, c.width, c.height);
    }
    ctx.scale(scale, scale);
    drawCard(ctx, card, W, H);
    ctx.restore();
  }, [card, orientation]);

  const def = CARD_TEMPLATES[card.template];
  const setField = (key: string, value: string) => setCard((c) => ({ ...c, fields: { ...c.fields, [key]: value } }));
  const timelineEnd = Math.max(1, Math.min(MAX_TIMELINE_SEC, totalDuration || MAX_TIMELINE_SEC));

  async function save(asNew: boolean) {
    if (!cardReady(card)) {
      toast({ title: "Add the card text first", description: card.template === "data" ? "A data card needs a heading and at least one fact." : "Fill in the main line.", variant: "destructive" });
      return;
    }
    if (asNew && overlays.length >= MAX_OVERLAYS) {
      toast({ title: "Overlay limit reached", description: `A project can hold up to ${MAX_OVERLAYS} overlays.`, variant: "destructive" });
      return;
    }
    setBusy(true);
    try {
      const file = await renderCardFile(card, orientation);
      const objectPath = await uploadFile(file);
      const wanted = Number(seconds);
      const dur = (start: number) => clamp(Math.min(Number.isFinite(wanted) && wanted > 0 ? wanted : def.defaultSec, timelineEnd - start), 0.3, MAX_TIMELINE_SEC);
      if (!asNew && selected) {
        setOverlays((prev) => prev.map((o) => (o.id === selected.id ? { ...o, objectPath, name: cardName(card), card, durationSec: dur(o.startSec) } : o)));
        toast({ title: "Card updated" });
      } else {
        const start = clamp(playheadSec, 0, Math.max(0, timelineEnd - 0.3));
        const id = overlayId();
        const o: VideoOverlay = {
          kind: "image", id, name: cardName(card), objectPath, startSec: start, durationSec: dur(start), trimStart: 0,
          x: 0, y: 0, width: 1, height: 1, layout: "custom", volume: 0, cornerRadius: 0, borderWidth: 0, borderColor: "#ffffff",
          card,
        };
        setOverlays((prev) => [...prev, o]);
        setSelectedId(id);
        toast({ title: "Card added", description: `Starts at ${start.toFixed(1)}s. Drag it on the timeline to move it.` });
      }
    } catch (err) {
      toast({ title: "Card not saved", description: err instanceof Error ? err.message : "Try again.", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mb-4 rounded-xl border border-border/60 bg-secondary/20 p-4" data-testid="panel-cards">
      <h3 className="flex items-center gap-2 text-sm font-semibold"><LayoutTemplate className="h-4 w-4 text-primary" /> Cards</h3>
      <p className="mt-1 text-xs text-muted-foreground">Title cards, data cards, big numbers, name bars and credit tags with your own words and colours.</p>

      <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Card type">
        {(Object.keys(CARD_TEMPLATES) as CardTemplate[]).map((t) => (
          <Button key={t} type="button" size="sm" variant={card.template === t ? "default" : "outline"} role="radio" aria-checked={card.template === t}
            onClick={() => { setCard((c) => ({ ...c, template: t })); if (!selected) setSeconds(String(CARD_TEMPLATES[t].defaultSec)); }}
            data-testid={`button-card-${t}`}>
            {CARD_TEMPLATES[t].label}
          </Button>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-muted-foreground">{def.hint}</p>

      <div className="mt-3 grid gap-3 md:grid-cols-[1fr_auto]">
        <div className="space-y-2">
          {def.fields.map((f) => (
            <label key={f.key} className="block text-[11px] text-muted-foreground">
              {f.label}
              {f.multiline ? (
                <Textarea rows={2} maxLength={f.max} value={card.fields[f.key] ?? ""} placeholder={f.placeholder} onChange={(e) => setField(f.key, e.target.value)} className="mt-1 text-sm" data-testid={`input-card-${f.key}`} />
              ) : (
                <Input maxLength={f.max} value={card.fields[f.key] ?? ""} placeholder={f.placeholder} onChange={(e) => setField(f.key, e.target.value)} className="mt-1 h-8 text-sm" data-testid={`input-card-${f.key}`} />
              )}
            </label>
          ))}
        </div>
        <div className="space-y-3">
          <canvas ref={previewRef} className="w-full max-w-[360px] rounded-md border border-border/60" aria-label="Card preview" data-testid="canvas-card-preview" />
          <div>
            <div className="mb-1 text-[11px] text-muted-foreground">Colours</div>
            <div className="flex flex-wrap gap-2">
              {[...(brandColors ? [{ name: "My brand", ...brandColors }] : []), ...CARD_PALETTES].map((p) => (
                <button key={p.name} type="button" title={p.name} onClick={() => setCard((c) => ({ ...c, bg: p.bg, accent: p.accent, text: p.text }))}
                  className={`flex h-8 items-center gap-1 rounded-md border px-2 text-[11px] ${card.bg === p.bg && card.accent === p.accent ? "border-primary" : "border-border/60"}`}
                  data-testid={`button-card-palette-${p.name.toLowerCase().replace(/\s+/g, "-")}`}>
                  <span className="h-4 w-4 rounded-sm" style={{ background: p.bg }} />
                  <span className="h-4 w-1.5 rounded-sm" style={{ background: p.accent }} />
                  {p.name}
                </button>
              ))}
            </div>
            <div className="mt-2 flex gap-3 text-[11px] text-muted-foreground">
              {(["bg", "accent", "text"] as const).map((k) => (
                <label key={k} className="flex items-center gap-1">
                  <input type="color" value={card[k]} onChange={(e) => setCard((c) => ({ ...c, [k]: e.target.value }))} aria-label={`Card ${k} colour`} data-testid={`input-card-color-${k}`} />
                  {k === "bg" ? "Background" : k === "accent" ? "Accent" : "Text"}
                </label>
              ))}
            </div>
          </div>
          {onSaveBrandColors && !(brandColors && brandColors.bg === card.bg && brandColors.accent === card.accent && brandColors.text === card.text) && (
            <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs"
              onClick={() => void onSaveBrandColors({ bg: card.bg, accent: card.accent, text: card.text })
                .then(() => toast({ title: "Colours saved to your brand kit" }))
                .catch((err: unknown) => toast({ title: "Colours not saved", description: err instanceof Error ? err.message : "Try again.", variant: "destructive" }))}
              data-testid="button-save-brand-colors">
              Save these colours as my brand
            </Button>
          )}
          <label className="block text-[11px] text-muted-foreground">
            Shows for (seconds)
            <Input type="number" inputMode="decimal" min={0.5} step={0.5} value={seconds} onChange={(e) => setSeconds(e.target.value)} className="mt-1 h-8 w-28 text-sm" data-testid="input-card-seconds" />
          </label>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {selected ? (
          <>
            <Button type="button" size="sm" onClick={() => void save(false)} disabled={busy} data-testid="button-update-card">
              {busy && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />} Update selected card
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => void save(true)} disabled={busy} data-testid="button-add-card-copy">Add as new card</Button>
          </>
        ) : (
          <Button type="button" size="sm" onClick={() => void save(true)} disabled={busy} data-testid="button-add-card">
            {busy && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />} Add card at playhead
          </Button>
        )}
      </div>
    </section>
  );
}
