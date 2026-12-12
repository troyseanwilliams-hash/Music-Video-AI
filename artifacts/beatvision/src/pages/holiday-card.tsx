import { metaStartCreation } from "@/lib/metaPixel";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { Bot, Gift, ImagePlus, Images, Loader2, Lock, Mic, Music, Play, Pause, Sparkles, Wand2, X } from "lucide-react";
import { GENERATED_IMAGE_CREDITS_PER_VISUAL } from "@/lib/creditPricing";
import { CardCostTable } from "@/components/CardCostTable";
import { GREETING_GROUPS, greetingLinesFor, greetingMessage, lineHasGreeting, spokenGreeting, type GreetingGroup, type GreetingLine } from "@/lib/holidayGreetings";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { useSEO } from "@/hooks/useSEO";
import { CardExampleVideo, CardHowItWorks } from "@/components/cards/CardExample";
import { OwnVoice, takeReady, type OwnVoiceTake } from "@/components/cards/OwnVoice";
import { buildAuthUrl } from "@/lib/authIntent";
import { clearCardDraft, loadCardDraft, saveCardDraft, type CardDraftFields } from "@/lib/cardDraft";
import { trackEvent } from "@/lib/analytics";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { probeAudioDuration } from "@/components/montage/audioClipTypes";
import { normalizeCaptions } from "@/components/montage/captions";
import { storageUrl } from "@/components/montage/overlayTypes";
import {
  CARD_BACKGROUNDS, type CardBackground, HOLIDAY_AI_VOICE_CREDITS, HOLIDAY_ALTERNATE_PRESET_VOICE_CREDITS, HOLIDAY_RECORDED_VOICE_CREDITS, HOLIDAY_RECORDING_MAX_SEC,
  drawHolidayCard, HOLIDAY_LOOKS, HOLIDAY_MAX_PHOTOS, HOLIDAY_MESSAGE_MAX, HOLIDAY_MESSAGE_MIN, HOLIDAY_THEME_IDS,
  holidayFrame, holidayTimeline, renderHolidayCardFile, TRIAL_HOLIDAY_THEME, VOICE_START_SEC, INTRO_SEC, OUTRO_SEC,
  DEFAULT_PRESET_VOICE_KEY, holidayPresetVoiceCredits, type HolidayTheme,
} from "@/lib/holidayCards";

interface Status { paid: boolean; made: number; firstFree: boolean; cardCredits: number; nextCardCredits: number; creditsRemaining: number; signedIn?: false; themes: { id: HolidayTheme; label: string; locked: boolean }[] }
interface Voice { id: string; label: string; previewPath: string }
/** A photo picked before signing up has no objectPath yet: its file uploads once they have an account. */
interface Photo { id: string; name: string; objectPath: string; preview: string; file?: File }

const NARRATION_CREDITS_PER_1000 = HOLIDAY_AI_VOICE_CREDITS;
/** Who speaks the message: an AI voice, the person themselves, or nobody. */
type VoiceMode = "ai" | "own" | "none";
/** Ready-made messages come already recorded in a female and a male voice that suit their tone. */
type PresetVoiceKey = "female" | "male";
interface PresetTake { objectPath: string; sec: number; captions?: unknown }
const PRESET_VOICE_FALLBACK: Record<GreetingGroup, { key: PresetVoiceKey; name: string }[]> = {
  funny: [{ key: "female", name: "Jessica" }, { key: "male", name: "Roger" }],
  cheeky: [{ key: "female", name: "Jessica" }, { key: "male", name: "Roger" }],
  sentimental: [{ key: "female", name: "Lauren" }, { key: "male", name: "Jerry" }],
};
const recordedGroupFor = (line: GreetingLine): GreetingGroup => line.recordingGroup ?? line.group;

async function uploadFile(file: File): Promise<string> {
  const res = await fetch("/api/storage/uploads/request-url", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: file.name, size: file.size, contentType: file.type }),
  });
  if (!res.ok) throw new Error("Could not start the upload.");
  const { uploadURL, objectPath } = await res.json();
  const put = await fetch(uploadURL, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
  if (!put.ok) throw new Error(`Upload failed (${put.status}).`);
  return objectPath as string;
}

/** Loads an image for drawing on a canvas (null while loading or on error). */
function useImage(src: string | null): HTMLImageElement | null {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    setImg(null);
    if (!src) return;
    const el = new Image();
    el.onload = () => setImg(el);
    el.src = src;
    return () => { el.onload = null; };
  }, [src]);
  return img;
}

function CardPreview({ theme, kind, headline, sub, portrait, site = false, bg = "glow", photo = null, scale = 0.25, className = "w-full rounded-lg border border-border/60", testId }: {
  theme: HolidayTheme; kind: "intro" | "outro"; headline: string; sub: string; portrait: boolean; site?: boolean;
  bg?: CardBackground; photo?: HTMLImageElement | null; scale?: number; className?: string; testId?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const { W, H } = holidayFrame(portrait);
    canvas.width = W * scale;
    canvas.height = H * scale;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    drawHolidayCard(ctx, theme, kind, { headline, sub, site }, W, H, bg, photo);
  }, [theme, kind, headline, sub, site, portrait, bg, photo, scale]);
  return <canvas ref={ref} className={className} data-testid={testId ?? `preview-holiday-${kind}`} />;
}

export default function HolidayCard() {
  useSEO({
    title: "Holiday, Birthday & Valentine's Video Cards",
    description: "Turn your photos into a narrated video card in minutes, for the holidays, birthdays or Valentine's Day. Pick a theme, add a message and a voice, and share it.",
    canonical: "/holiday-card",
  });
  const { user, isAuthenticated, isLoading } = useAuth();
  const { toast } = useToast();
  const [, setLocation] = useLocation();

  const [status, setStatus] = useState<Status | null>(null);
  const [voices, setVoices] = useState<Voice[]>([]);
  // ?theme=birthday or ?theme=valentine opens that card straight away.
  const startTheme = (() => {
    const t = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search).get("theme");
    return t && (HOLIDAY_THEME_IDS as string[]).includes(t) ? (t as HolidayTheme) : TRIAL_HOLIDAY_THEME;
  })();
  const [theme, setTheme] = useState<HolidayTheme>(startTheme);
  const [portrait, setPortrait] = useState(true);
  const [background, setBackground] = useState<CardBackground>("glow");
  const [voiceMode, setVoiceMode] = useState<VoiceMode>("ai");
  const [ownMode, setOwnMode] = useState<"script" | "free">("script");
  const [ownTake, setOwnTake] = useState<OwnVoiceTake | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const firstPhoto = useImage(photos[0]?.preview ?? null);
  const bgPhoto = background === "photo" ? firstPhoto : null;
  const [uploading, setUploading] = useState(0);
  const [headline, setHeadline] = useState(HOLIDAY_LOOKS[startTheme].headline);
  const [from, setFrom] = useState("");
  const [closing, setClosing] = useState(HOLIDAY_LOOKS[startTheme].closing);
  const [message, setMessage] = useState("");
  const [voiceId, setVoiceId] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const previewRef = useRef<HTMLAudioElement | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState<"upload" | "ai" | "library">("upload");
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiCount, setAiCount] = useState(2);
  const [aiBusy, setAiBusy] = useState<string | null>(null);
  const [library, setLibrary] = useState<{ id: string; objectPath: string }[] | null>(null);
  const editedHeadline = useRef(false);
  const editedClosing = useRef(false);
  const [greetingGroup, setGreetingGroup] = useState<GreetingGroup>("funny");
  const [pickedLine, setPickedLine] = useState<GreetingLine | null>(null);
  const generatedMessage = useRef("");
  const [presetKey, setPresetKey] = useState<PresetVoiceKey>(DEFAULT_PRESET_VOICE_KEY);
  const [customVoice, setCustomVoice] = useState(false);
  const [presetNames, setPresetNames] = useState(PRESET_VOICE_FALLBACK);
  const [presetLoading, setPresetLoading] = useState(false);
  /** The ready-made line playing (or loading) from its own play button in the list. */
  const [linePlaying, setLinePlaying] = useState<{ id: number; loading: boolean } | null>(null);
  const presetCache = useRef(new Map<string, Promise<PresetTake>>());
  // Visitors build the whole card first; the account comes when they press Create.
  const [autoCreate, setAutoCreate] = useState(false);
  const uploadingIds = useRef(new Set<string>());
  const restored = useRef(false);

  // Cards made without a plan or credit pack show "aibeatsync.com" on the final card.
  const siteTag = !!status && !status.paid;
  const subtitlesAllowed = !!user && (user.isAdmin || user.subscriptionStatus === "active");

  // Status (free first card, credits) for visitors and accounts alike; it is
  // fetched again after sign-up so the real balance shows.
  useEffect(() => {
    if (isLoading) return;
    fetch("/api/holiday/status", { credentials: "include" }).then((r) => (r.ok ? r.json() : null)).then((s) => s && setStatus(s)).catch(() => {});
  }, [isLoading, isAuthenticated]);

  useEffect(() => {
    fetch("/api/narrations/voices", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { voices: Voice[]; defaultVoiceId: string } | null) => {
        if (!d) return;
        setVoices(d.voices);
        setVoiceId((v) => v || d.defaultVoiceId || d.voices[0]?.id || "");
      })
      .catch(() => {});
    fetch("/api/holiday/preset-voices", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { voices?: typeof PRESET_VOICE_FALLBACK } | null) => { if (d?.voices?.funny && d.voices.sentimental) setPresetNames(d.voices); })
      .catch(() => {});
    trackEvent("holiday_card_opened");
    return () => previewRef.current?.pause();
  }, []);

  // Bring back a card started before signing up (photos included).
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const resume = new URLSearchParams(window.location.search).get("resume") === "1";
    void loadCardDraft().then((d) => {
      if (!d) return;
      const f = d.fields;
      setTheme(f.theme); setPortrait(f.portrait); setBackground(f.background); setVoiceMode(f.voiceMode); setOwnMode(f.ownMode);
      setHeadline(f.headline); setFrom(f.from); setClosing(f.closing); setMessage(f.message);
      if (f.voiceId) setVoiceId(f.voiceId);
      setGreetingGroup(f.greetingGroup); setPresetKey(f.presetKey); setCustomVoice(f.customVoice);
      editedHeadline.current = f.editedHeadline; editedClosing.current = f.editedClosing;
      generatedMessage.current = f.generatedMessage;
      const restoredLine = f.pickedLineId == null ? null
        : GREETING_GROUPS.flatMap((g) => greetingLinesFor(f.theme, g.id)).find((l) => l.id === f.pickedLineId) ?? null;
      setPickedLine(restoredLine);
      if (restoredLine) setGreetingGroup(restoredLine.group);
      setPhotos(d.photos.map((p) => {
        const file = new File([p.blob], p.name, { type: p.type });
        return { id: p.id, name: p.name, objectPath: "", preview: URL.createObjectURL(file), file };
      }));
      trackEvent("holiday_card_draft_resumed", { photos: d.photos.length, theme: f.theme });
      if (resume && d.pendingCreate) setAutoCreate(true);
      // The draft has done its job; it is saved again if they leave for sign-up again.
      void clearCardDraft();
    });
  }, []);

  // Photos picked before signing up upload as soon as there is an account.
  useEffect(() => {
    if (!isAuthenticated) return;
    for (const p of photos) {
      if (p.objectPath || !p.file || uploadingIds.current.has(p.id)) continue;
      uploadingIds.current.add(p.id);
      setUploading((n) => n + 1);
      uploadFile(p.file)
        .then((objectPath) => setPhotos((list) => list.map((x) => (x.id === p.id ? { ...x, objectPath, file: undefined } : x))))
        .catch((err) => {
          setPhotos((list) => list.filter((x) => x.id !== p.id));
          toast({ title: `${p.name} didn't upload`, description: err instanceof Error ? err.message : "Add it again.", variant: "destructive" });
        })
        .finally(() => { uploadingIds.current.delete(p.id); setUploading((n) => n - 1); });
    }
  }, [isAuthenticated, photos, toast]);

  function draftFields(): CardDraftFields {
    return {
      theme, portrait, background, voiceMode, ownMode, headline, from, closing, message, voiceId, greetingGroup,
      pickedLineId: pickedLine?.id ?? null, presetKey, customVoice, generatedMessage: generatedMessage.current,
      editedHeadline: editedHeadline.current, editedClosing: editedClosing.current,
    };
  }

  /** Saves the card in this browser and goes to sign-up; it comes back filled in. */
  async function continueToSignUp(pendingCreate: boolean) {
    previewRef.current?.pause();
    const files = photos.filter((p) => p.file);
    await saveCardDraft({
      fields: draftFields(),
      photos: files.map((p) => ({ id: p.id, name: p.name, type: p.file!.type, blob: p.file! })),
      pendingCreate,
    });
    trackEvent("holiday_card_draft_saved", { photos: files.length, theme });
    setLocation(buildAuthUrl("/register", { returnTo: "/holiday-card?resume=1" }));
  }

  function pickTheme(id: HolidayTheme) {
    setTheme(id);
    if (!editedHeadline.current) setHeadline(HOLIDAY_LOOKS[id].headline);
    if (!editedClosing.current) setClosing(HOLIDAY_LOOKS[id].closing);
    // A picked line keeps up with the theme: swap in the new greeting, or drop
    // a Christmas line that does not suit the new theme. Edited text is kept.
    if (pickedLine && message === generatedMessage.current) {
      const still = greetingLinesFor(id, pickedLine.group).some((l) => l.id === pickedLine.id);
      if (still) {
        const next = greetingMessage(pickedLine, id);
        generatedMessage.current = next;
        setMessage(next);
      } else {
        // Keep the words they picked; the line just is not a ready-made
        // recording for this theme, so it becomes their own text.
        generatedMessage.current = "";
        setPickedLine(null);
      }
    }
  }

  function pickLine(line: GreetingLine) {
    const next = greetingMessage(line, theme);
    generatedMessage.current = next;
    setPickedLine(line);
    setMessage(next);
    previewRef.current?.pause();
    setPreviewing(false);
    setLinePlaying(null);
    setPresetKey(DEFAULT_PRESET_VOICE_KEY);
    setCustomVoice(false);
    trackEvent("holiday_card_line_picked", { line: line.id, group: line.group, theme });
  }

  /** The ready-made recording for a line, made on first use and shared after that. */
  function presetTake(lineId: number, key: PresetVoiceKey): Promise<PresetTake> {
    const id = `${theme}/${lineId}-${key}`;
    let take = presetCache.current.get(id);
    if (!take) {
      take = fetch("/api/holiday/preset-voice", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme, lineId, voice: key }),
      }).then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.objectPath) throw new Error(data?.error || "The ready-made voice isn't available right now.");
        return data as PresetTake;
      });
      take.catch(() => presetCache.current.delete(id));
      presetCache.current.set(id, take);
    }
    return take;
  }

  /** Plays a ready-made line exactly as it's stored, without picking it. */
  async function toggleLinePreview(line: GreetingLine) {
    previewRef.current?.pause();
    setPreviewing(false);
    if (linePlaying?.id === line.id) return setLinePlaying(null);
    setLinePlaying({ id: line.id, loading: true });
    try {
      const take = await presetTake(line.id, presetKey);
      const audio = new Audio(storageUrl(take.objectPath));
      previewRef.current = audio;
      audio.onended = () => setLinePlaying((p) => (p?.id === line.id ? null : p));
      audio.onpause = audio.onended;
      setLinePlaying((p) => (p?.id === line.id ? { id: line.id, loading: false } : p));
      await audio.play().catch(() => setLinePlaying(null));
      trackEvent("holiday_card_preset_previewed", { line: line.id, voice: presetKey, theme });
    } catch (err) {
      setLinePlaying(null);
      toast({ title: "Couldn't play it", description: err instanceof Error ? err.message : "Please try again.", variant: "destructive" });
    }
  }

  async function togglePresetPreview() {
    setLinePlaying(null);
    previewRef.current?.pause();
    if (previewing) return setPreviewing(false);
    if (!pickedLine) return;
    setPresetLoading(true);
    try {
      const take = await presetTake(pickedLine.id, presetKey);
      const audio = new Audio(storageUrl(take.objectPath));
      previewRef.current = audio;
      audio.onended = () => setPreviewing(false);
      setPreviewing(true);
      await audio.play().catch(() => setPreviewing(false));
      trackEvent("holiday_card_preset_previewed", { line: pickedLine.id, voice: presetKey, theme });
    } catch (err) {
      toast({ title: "Couldn't play it", description: err instanceof Error ? err.message : "Please try again.", variant: "destructive" });
    } finally {
      setPresetLoading(false);
    }
  }

  async function addPhotos(files: FileList | null) {
    const list = Array.from(files ?? []).filter((f) => /^image\/(png|jpeg|webp)$/.test(f.type));
    if (!list.length) return;
    if (list.length > room) toast({ title: `Up to ${HOLIDAY_MAX_PHOTOS} photos`, description: `Only the first ${Math.max(0, room)} were added.` });
    if (!isAuthenticated) {
      // Kept in the browser until they sign up.
      setPhotos((p) => [...p, ...list.slice(0, Math.max(0, room)).map((file) => ({ id: crypto.randomUUID(), name: file.name, objectPath: "", preview: URL.createObjectURL(file), file }))]);
      return;
    }
    for (const file of list.slice(0, Math.max(0, room))) {
      setUploading((n) => n + 1);
      try {
        const objectPath = await uploadFile(file);
        setPhotos((p) => [...p, { id: crypto.randomUUID(), name: file.name, objectPath, preview: URL.createObjectURL(file) }]);
      } catch (err) {
        toast({ title: "Photo not added", description: err instanceof Error ? err.message : "Try again.", variant: "destructive" });
      } finally {
        setUploading((n) => n - 1);
      }
    }
  }

  const room = HOLIDAY_MAX_PHOTOS - photos.length;
  const addAsset = (objectPath: string, name: string) =>
    setPhotos((p) => (p.length >= HOLIDAY_MAX_PHOTOS || p.some((x) => x.objectPath === objectPath) ? p : [...p, { id: crypto.randomUUID(), name, objectPath, preview: storageUrl(objectPath) }]));

  async function openLibrary() {
    setSource("library");
    if (library || !isAuthenticated) return;
    try {
      const d = await fetch("/api/image-assets?limit=60", { credentials: "include" }).then((r) => r.json());
      setLibrary(Array.isArray(d.assets) ? d.assets.map((a: { id: string; objectPath: string }) => ({ id: a.id, objectPath: a.objectPath })) : []);
    } catch {
      setLibrary([]);
    }
  }

  async function createImages() {
    const count = Math.min(aiCount, room);
    if (!aiPrompt.trim() || count < 1 || aiBusy) return;
    setAiBusy("Starting…");
    try {
      const res = await fetch("/api/image-packs", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: aiPrompt.trim(), style: "realistic", imageCount: count, aspectRatio: portrait ? "9:16" : "16:9" }),
      });
      const job = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(job?.error || "Images could not be started.");
      const deadline = Date.now() + 8 * 60_000;
      let status = job.status as string;
      while (status !== "ready" && status !== "failed" && Date.now() < deadline) {
        setAiBusy(status === "pending_approval" ? "Waiting for a quick review…" : "Creating your images…");
        await new Promise((r) => setTimeout(r, 3000));
        const poll = await fetch(`/api/jobs/${job.id}`, { credentials: "include" }).then((r) => r.json()).catch(() => null);
        status = poll?.status ?? poll?.job?.status ?? status;
      }
      if (status !== "ready") throw new Error(status === "failed" ? "The images could not be made. Any credits for them are refunded." : "Your images are still being made. They will appear under From my images when ready.");
      const d = await fetch(`/api/image-assets?jobId=${job.id}`, { credentials: "include" }).then((r) => r.json());
      const made = (Array.isArray(d.assets) ? d.assets : []) as { objectPath: string }[];
      made.forEach((a, i) => addAsset(a.objectPath, `AI image ${i + 1}`));
      setLibrary(null);
      trackEvent("holiday_card_images", { count: made.length });
      toast({ title: `${made.length} image${made.length === 1 ? "" : "s"} added`, description: "They're also saved in your Images library." });
    } catch (err) {
      toast({ title: "Images not created", description: err instanceof Error ? err.message : "Please try again.", variant: "destructive" });
    } finally {
      setAiBusy(null);
    }
  }

  function togglePreview() {
    const voice = voices.find((v) => v.id === voiceId);
    if (!voice) return;
    previewRef.current?.pause();
    if (previewing) return setPreviewing(false);
    const audio = new Audio(voice.previewPath);
    previewRef.current = audio;
    audio.onended = () => setPreviewing(false);
    setPreviewing(true);
    void audio.play().catch(() => setPreviewing(false));
  }

  const chars = message.trim().length;
  const recordMode = voiceMode === "own";
  // An unedited ready-made message plays the recording made for it, unless they chose another voice.
  const presetAvailable = voiceMode === "ai" && !!pickedLine && chars > 0 && message === generatedMessage.current;
  const usingPreset = presetAvailable && !customVoice;
  const withVoice = voiceMode === "ai" && !usingPreset && !!voiceId && chars > 0;
  const voiceCredits = usingPreset ? (user?.isAdmin ? 0 : holidayPresetVoiceCredits(presetKey))
    : withVoice ? Math.max(NARRATION_CREDITS_PER_1000, Math.ceil(chars / 1000) * NARRATION_CREDITS_PER_1000) : 0;
  const recordCredits = recordMode && ownTake && !user?.isAdmin ? HOLIDAY_RECORDED_VOICE_CREDITS : 0;
  const themeLocked = !!status?.themes.find((t) => t.id === theme)?.locked;
  const cardCredits = status && !status.paid ? status.cardCredits : 0;
  const totalCredits = cardCredits + voiceCredits + recordCredits;
  const usedUp = status ? !status.paid && status.creditsRemaining < totalCredits : false;
  const problems = useMemo(() => {
    const p: string[] = [];
    if (!photos.length) p.push("Add at least one photo.");
    if (!headline.trim()) p.push("Add a greeting.");
    if (voiceMode === "ai" && !chars) p.push("Write a message for the voice to read, or choose Music only.");
    if (withVoice && chars < HOLIDAY_MESSAGE_MIN) p.push(`A spoken message needs at least ${HOLIDAY_MESSAGE_MIN} characters, or choose Music only.`);
    if (recordMode && !ownTake) p.push("Record your message, or choose AI voice or Music only.");
    if (recordMode && ownTake?.uploadError) p.push("Your recording didn't upload. Record it again.");
    else if (recordMode && ownTake && !takeReady(ownTake)) p.push("Your captions are almost ready…");
    if (background === "photo" && !photos.length) p.push("The Your photo background uses your first photo. Add a photo first.");
    if (themeLocked) p.push("This theme comes with any plan or credit pack.");
    if (usedUp) p.push(`This card needs ${totalCredits} credits and you have ${status?.creditsRemaining ?? 0}.`);
    return p;
  }, [photos.length, headline, withVoice, chars, themeLocked, usedUp, totalCredits, status?.creditsRemaining, recordMode, ownTake, voiceMode, background]);

  async function create() {
    if (problems.length || busy || uploading) return;
    metaStartCreation("card");
    if (!isAuthenticated) return void continueToSignUp(true);
    if (photos.some((p) => !p.objectPath)) return;
    try {
      setBusy("Drawing your cards…");
      const sub = from.trim() ? `from ${from.trim()}` : "";
      const [introPath, outroPath] = await Promise.all([
        renderHolidayCardFile(theme, "intro", { headline: headline.trim(), sub }, portrait, background, bgPhoto).then(uploadFile),
        renderHolidayCardFile(theme, "outro", { headline: closing.trim() || HOLIDAY_LOOKS[theme].closing, sub: from.trim() ? `Love, ${from.trim()}` : "", site: siteTag }, portrait, background, bgPhoto).then(uploadFile),
      ]);

      let voice: { objectPath: string; sec: number; captions?: { s: number; e: number; t: string }[]; captionsOn?: boolean } | null = null;
      if (recordMode && ownTake?.objectPath) {
        const captions = ownTake.captions.map((c) => ({ ...c, t: c.t.trim() })).filter((c) => c.t);
        voice = { objectPath: ownTake.objectPath, sec: ownTake.recording.sec, captions, captionsOn: ownTake.captionsOn };
      } else if (usingPreset && pickedLine) {
        setBusy("Adding the voice…");
        const take = await presetTake(pickedLine.id, presetKey);
        voice = { objectPath: take.objectPath, sec: take.sec, captions: normalizeCaptions(take.captions) };
      } else if (withVoice) {
        setBusy("Recording the voice…");
        const res = await fetch("/api/narrations", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json", "Idempotency-Key": `holiday-${crypto.randomUUID()}` },
          body: JSON.stringify({ script: message.trim(), voiceId, title: `Holiday card: ${headline.trim()}`.slice(0, 60) }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || "The voice could not be started.");
        let n = data.narration as { id: string; status: string; error?: string; result?: { audioObjectPath: string; captions?: unknown } };
        const deadline = Date.now() + 10 * 60_000;
        while (n.status !== "ready" && n.status !== "failed" && Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, 2000));
          const poll = await fetch(`/api/narrations/${n.id}`, { credentials: "include" });
          if (poll.ok) n = (await poll.json()).narration;
        }
        if (n.status !== "ready" || !n.result?.audioObjectPath) throw new Error(n.error || "The voice took too long. Any credits for it are refunded.");
        const sec = await probeAudioDuration(storageUrl(n.result.audioObjectPath));
        if (!sec) throw new Error("The voice recording could not be read. Try again.");
        voice = { objectPath: n.result.audioObjectPath, sec, captions: normalizeCaptions(n.result.captions) };
      }

      setBusy("Adding the holiday music…");
      const musicRes = await fetch(`/api/holiday/music/${theme}`, { method: "POST", credentials: "include" });
      const music = await musicRes.json().catch(() => ({}));
      if (!musicRes.ok) throw new Error(music?.error || "Holiday music is not available right now.");

      setBusy("Starting your video…");
      const { photoSec, total } = holidayTimeline(photos.length, voice?.sec ?? 0);
      const body = {
        name: `Holiday card: ${headline.trim()}`.slice(0, 120),
        holidayCard: { theme },
        segments: [
          { objectPath: introPath, kind: "photo", durationSec: INTRO_SEC },
          ...photos.map((p) => ({ objectPath: p.objectPath, kind: "photo", durationSec: photoSec })),
          { objectPath: outroPath, kind: "photo", durationSec: OUTRO_SEC },
        ],
        music: { objectPath: music.objectPath, mode: "replace", volume: 0.7, loop: false, fade: true },
        transition: { type: "crossfade", durationSec: 0.8 },
        resolution: status?.paid ? "1080p" : "720p",
        orientation: portrait ? "portrait" : "landscape",
        acceptCopyright: true,
        ...(voice ? {
          audioClips: [{
            id: "holiday-voice",
            name: "Holiday message",
            objectPath: voice.objectPath,
            startSec: VOICE_START_SEC,
            durationSec: Math.round(Math.min(voice.sec, total - VOICE_START_SEC - 0.1) * 100) / 100,
            trimStart: 0,
            volume: 1,
            role: "voice",
            ...(voice.captions?.length ? { captions: voice.captions, captionsOn: recordMode ? !!voice.captionsOn : subtitlesAllowed } : {}),
          }],
        } : {}),
      };
      const res = await fetch("/api/studio/render", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Your card could not be started (${res.status}).`);
      trackEvent("holiday_card_created", { theme, photos: photos.length, voice: withVoice || usingPreset, preset: usingPreset, paid: !!status?.paid, background, recorded: recordMode && !!ownTake, ...(recordMode ? { freestyle: ownMode === "free", captions: !!voice?.captions?.length && !!voice.captionsOn } : {}) });
      void clearCardDraft();
      setLocation(`/jobs/${data.job.id}`);
    } catch (err) {
      toast({ title: "Card not created", description: err instanceof Error ? err.message : "Please try again.", variant: "destructive" });
    } finally {
      setBusy(null);
    }
  }

  // They pressed Create before signing up: make the card once photos are uploaded.
  useEffect(() => {
    if (!autoCreate || !isAuthenticated || !status || status.signedIn === false || busy || uploading > 0) return;
    if (photos.some((p) => !p.objectPath)) return;
    setAutoCreate(false);
    if (problems.length) {
      toast({ title: "Almost there", description: problems[0] });
      return;
    }
    void create();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoCreate, isAuthenticated, status, busy, uploading, photos, problems]);

  if (isLoading) return null;
  const visitor = !isAuthenticated;

  return (
    <div className="container mx-auto max-w-5xl px-4 py-8" data-testid="page-holiday-card">
      <div className="mb-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight sm:text-3xl"><Gift className="h-6 w-6 text-primary" /> Make a video card</h1>
            <p className="mt-1 text-sm text-muted-foreground">Photos, music and your message.</p>
          </div>
          <a href="#holiday-preview" className="mt-1 shrink-0 rounded-full border border-border/70 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10" data-testid="link-holiday-preview">Preview</a>
        </div>
        {visitor && (
          <p className="mt-2 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-sm font-medium" data-testid="text-holiday-visitor">
            Your first card is free — your 150 welcome credits cover it.
          </p>
        )}
        {!visitor && status && !status.paid && (
          <p className="mt-3 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-sm" data-testid="text-holiday-trial">
            {status.firstFree ? "Your first card is free. After that, each" : "Each"} card uses {status.nextCardCredits} credits (you have {status.creditsRemaining}), plus the voice if you add one. Make as many as your credits allow, in any theme. The closing card shows a small &ldquo;aibeatsync.com&rdquo;; <Link href="/pricing" className="font-semibold text-primary underline">any plan or credit pack</Link> makes unlimited cards without it.
          </p>
        )}
      </div>

      <div className="grid gap-8 md:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <section>
            <h2 className="mb-2 text-sm font-semibold">1. Theme</h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {HOLIDAY_THEME_IDS.map((id) => {
                const locked = !!status?.themes.find((t) => t.id === id)?.locked;
                const look = HOLIDAY_LOOKS[id];
                return (
                  <button key={id} type="button" onClick={() => pickTheme(id)}
                    className={`relative rounded-lg border p-3 text-left text-sm ${theme === id ? "border-primary ring-2 ring-primary/40" : "border-border/60"}`}
                    style={{ background: `linear-gradient(180deg, ${look.bg[0]}, ${look.bg[1]})`, color: look.text }}
                    data-testid={`button-holiday-theme-${id}`}>
                    <span className="font-semibold">{look.label}</span>
                    {locked && <Lock className="absolute right-2 top-2 h-3.5 w-3.5 opacity-80" aria-label="Plans and credit packs" />}
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex gap-2 text-sm">
              <Button type="button" size="sm" variant={portrait ? "default" : "outline"} onClick={() => setPortrait(true)} data-testid="button-holiday-portrait">Phone (9:16)</Button>
              <Button type="button" size="sm" variant={!portrait ? "default" : "outline"} onClick={() => setPortrait(false)} data-testid="button-holiday-landscape">Widescreen (16:9)</Button>
            </div>
            <h3 className="mb-2 mt-4 text-xs font-semibold">Background</h3>
            <div className="grid grid-cols-5 gap-2" data-testid="holiday-backgrounds">
              {CARD_BACKGROUNDS.map((b) => (
                <button key={b.id} type="button" onClick={() => setBackground(b.id)}
                  className={`overflow-hidden rounded-lg border text-left ${background === b.id ? "border-primary ring-2 ring-primary/40" : "border-border/60"}`}
                  data-testid={`button-holiday-bg-${b.id}`}>
                  <CardPreview theme={theme} kind="intro" headline={HOLIDAY_LOOKS[theme].headline} sub="" portrait bg={b.id}
                    photo={b.id === "photo" ? firstPhoto : null} scale={0.08} className={`block w-full ${portrait ? "aspect-[9/16]" : "aspect-video"}`} testId={`preview-bg-${b.id}`} />
                  <span className="block truncate px-1 py-1 text-center text-[10px] sm:text-[11px]">{b.label}</span>
                </button>
              ))}
            </div>
            {background === "photo" && <p className="mt-1 text-[11px] text-muted-foreground">Uses your first photo, softly blurred behind the greeting.</p>}
          </section>

          <section>
            <h2 className="mb-2 text-sm font-semibold">2. Photos <span className="font-normal text-muted-foreground">({photos.length}/{HOLIDAY_MAX_PHOTOS})</span></h2>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {photos.map((p) => (
                <div key={p.id} className="relative aspect-square overflow-hidden rounded-md border border-border/60">
                  <img src={p.preview} alt={p.name} className="h-full w-full object-cover" />
                  <button type="button" aria-label="Remove photo" className="absolute right-1 top-1 rounded-full bg-black/70 p-1 text-white"
                    onClick={() => setPhotos((list) => list.filter((x) => x.id !== p.id))}><X className="h-3 w-3" /></button>
                </div>
              ))}
              {photos.length < HOLIDAY_MAX_PHOTOS && (
                <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading > 0}
                  className="flex aspect-square flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border text-xs text-muted-foreground"
                  data-testid="button-holiday-add-photos">
                  {uploading > 0 ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
                  {uploading > 0 ? "Uploading…" : "Add photos"}
                </button>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button type="button" size="sm" variant={source === "upload" ? "default" : "outline"} onClick={() => { setSource("upload"); fileRef.current?.click(); }} disabled={room <= 0} data-testid="button-holiday-source-upload">
                <ImagePlus className="mr-1 h-3.5 w-3.5" /> Upload your photos
              </Button>
              <Button type="button" size="sm" variant={source === "ai" ? "default" : "outline"} onClick={() => setSource("ai")} disabled={room <= 0} data-testid="button-holiday-source-ai">
                <Wand2 className="mr-1 h-3.5 w-3.5" /> Create with AI
              </Button>
              <Button type="button" size="sm" variant={source === "library" ? "default" : "outline"} onClick={() => void openLibrary()} disabled={room <= 0} data-testid="button-holiday-source-library">
                <Images className="mr-1 h-3.5 w-3.5" /> From my images
              </Button>
            </div>
            {source === "ai" && visitor && (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-border/60 p-3 text-xs" data-testid="panel-holiday-ai-signup">
                <span>Creating images with AI needs a free account. Your card so far is kept.</span>
                <Button type="button" size="sm" variant="outline" onClick={() => void continueToSignUp(false)}>Sign up free</Button>
              </div>
            )}
            {source === "ai" && !visitor && (
              <div className="mt-3 space-y-2 rounded-lg border border-border/60 p-3" data-testid="panel-holiday-ai">
                <Textarea value={aiPrompt} rows={2} maxLength={500} onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="A golden retriever in a Santa hat by a glowing Christmas tree, cozy living room"
                  data-testid="input-holiday-ai-prompt" />
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <label className="flex items-center gap-1">Images
                    <select value={aiCount} onChange={(e) => setAiCount(Number(e.target.value))} className="h-8 rounded-md border border-border/60 bg-background px-2" data-testid="select-holiday-ai-count">
                      {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </label>
                  <Button type="button" size="sm" onClick={() => void createImages()} disabled={!aiPrompt.trim() || !!aiBusy || room <= 0} data-testid="button-holiday-ai-create">
                    {aiBusy ? <><Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> {aiBusy}</> : <>Create images · {Math.min(aiCount, Math.max(room, 0)) * GENERATED_IMAGE_CREDITS_PER_VISUAL} credits</>}
                  </Button>
                </div>
                <p className="text-[11px] text-muted-foreground">Describe a festive scene. Don't name real people; AI images are made-up scenes, not photos of your family.</p>
              </div>
            )}
            {source === "library" && visitor && (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-border/60 p-3 text-xs" data-testid="panel-holiday-library-signup">
                <span>Using images you've made before needs a free account. Your card so far is kept.</span>
                <Button type="button" size="sm" variant="outline" onClick={() => void continueToSignUp(false)}>Sign up free</Button>
              </div>
            )}
            {source === "library" && !visitor && (
              <div className="mt-3 rounded-lg border border-border/60 p-3" data-testid="panel-holiday-library">
                {!library ? <Loader2 className="h-4 w-4 animate-spin" /> : library.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No images yet. Create some with AI or upload your photos.</p>
                ) : (
                  <div className="grid max-h-64 grid-cols-4 gap-2 overflow-y-auto sm:grid-cols-6">
                    {library.map((a) => {
                      const picked = photos.some((p) => p.objectPath === a.objectPath);
                      return (
                        <button key={a.id} type="button" onClick={() => addAsset(a.objectPath, "My image")} disabled={picked || room <= 0}
                          className={`relative aspect-square overflow-hidden rounded-md border ${picked ? "border-primary opacity-50" : "border-border/60"}`}>
                          <img src={storageUrl(a.objectPath)} alt="" loading="lazy" className="h-full w-full object-cover" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" multiple className="hidden"
              onChange={(e) => { const f = e.target.files; void addPhotos(f).finally(() => { if (fileRef.current) fileRef.current.value = ""; }); }} />
            <p className="mt-1 text-[11px] text-muted-foreground">Use photos you took or have permission to use. Pictures play in the order shown.</p>
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold">3. Words</h2>
            <label className="block text-xs">Greeting
              <Input value={headline} maxLength={40} onChange={(e) => { editedHeadline.current = true; setHeadline(e.target.value); }} data-testid="input-holiday-headline" />
            </label>
            <label className="block text-xs">From
              <Input value={from} maxLength={40} placeholder="The Williams Family" onChange={(e) => setFrom(e.target.value)} data-testid="input-holiday-from" />
            </label>
            <label className="block text-xs">Closing line
              <Input value={closing} maxLength={40} onChange={(e) => { editedClosing.current = true; setClosing(e.target.value); }} data-testid="input-holiday-closing" />
            </label>
          </section>

          <section className="space-y-3" data-testid="holiday-voice-section">
            <h2 className="text-sm font-semibold">4. Voice</h2>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Voice">
              {([
                { id: "ai", icon: Bot, label: "AI voice", note: "We read your message" },
                { id: "own", icon: Mic, label: "My own voice", note: `Record it yourself · +${HOLIDAY_RECORDED_VOICE_CREDITS} credits` },
                { id: "none", icon: Music, label: "Music only", note: "No spoken message" },
              ] as const).map((o) => (
                <button key={o.id} type="button" role="radio" aria-checked={voiceMode === o.id}
                  onClick={() => { previewRef.current?.pause(); setPreviewing(false); setVoiceMode(o.id); }}
                  className={`rounded-lg border p-3 text-left transition ${voiceMode === o.id ? "border-primary bg-primary/10 ring-1 ring-primary" : "border-border/60 hover:border-primary/50"}`}
                  data-testid={`button-voice-mode-${o.id}`}>
                  <o.icon className="mb-1 h-4 w-4 text-primary" />
                  <span className="block text-sm font-semibold">{o.label}</span>
                  <span className="block text-[11px] leading-snug text-muted-foreground">{o.note}</span>
                </button>
              ))}
            </div>

            {recordMode && (
              <div className="flex gap-2" role="radiogroup" aria-label="How you'll record">
                <Button type="button" size="sm" variant={ownMode === "script" ? "default" : "outline"} onClick={() => setOwnMode("script")} data-testid="button-own-mode-script">Write it first</Button>
                <Button type="button" size="sm" variant={ownMode === "free" ? "default" : "outline"} onClick={() => setOwnMode("free")} data-testid="button-own-mode-free">Freestyle</Button>
              </div>
            )}
            {recordMode && ownMode === "free" && (
              <p className="text-xs text-muted-foreground">Just talk from the heart. We&rsquo;ll write captions from whatever you say.</p>
            )}

            {(voiceMode === "ai" || (recordMode && ownMode === "script")) && (<>
            <div className="space-y-2 rounded-md border border-border/60 p-3" data-testid="holiday-greeting-lines">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium">Start from a ready-made message</span>
                {GREETING_GROUPS.map((g) => (
                  <Button key={g.id} type="button" size="sm" variant={greetingGroup === g.id ? "default" : "outline"} className="h-7 px-2 text-xs"
                    onClick={() => setGreetingGroup(g.id)} data-testid={`button-greeting-group-${g.id}`}>{g.label}</Button>
                ))}
              </div>
              <div className="max-h-48 space-y-1 overflow-y-auto pr-1">
                {greetingLinesFor(theme, greetingGroup).map((l) => (
                  <div key={l.id} className={`flex items-start gap-1 rounded hover:bg-muted ${pickedLine?.id === l.id && message === generatedMessage.current ? "bg-primary/15 ring-1 ring-primary/50" : ""}`}>
                    {voiceMode === "ai" && (
                      <button type="button" onClick={() => void toggleLinePreview(l)}
                        aria-label={linePlaying?.id === l.id ? "Stop" : `Hear this message (${presetNames[recordedGroupFor(l)].find((v) => v.key === presetKey)?.name ?? "voice"})`}
                        className="mt-1 shrink-0 rounded-full border border-border/60 p-1 text-primary hover:border-primary"
                        data-testid={`button-greeting-play-${l.id}`}>
                        {linePlaying?.id === l.id ? (linePlaying.loading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Pause className="h-3 w-3" />) : <Play className="h-3 w-3" />}
                      </button>
                    )}
                    <button type="button" onClick={() => pickLine(l)}
                      className="block w-full px-2 py-1.5 text-left text-xs leading-snug"
                      data-testid={`button-greeting-line-${l.id}`}>
                      {l.text}{!lineHasGreeting(l, theme) && <> <span className="font-semibold text-primary">{spokenGreeting(theme)}</span></>}
                    </button>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground">{recordMode ? <>Pick one to read, or write your own below. Ending with &ldquo;{spokenGreeting(theme)}&rdquo; is a nice touch.</> : <>Press &#9654; to hear a message exactly as it&rsquo;s recorded. The voice ends with &ldquo;{spokenGreeting(theme)}&rdquo; unless the line already says it. You can edit it below.</>}</p>
            </div>
            <label className="block text-xs">{recordMode ? "What you\u2019ll say" : "Message to read aloud"}
              <Textarea value={message} rows={4} maxLength={HOLIDAY_MESSAGE_MAX}
                placeholder="What a year it's been! The kids started school, we finally took that trip to the lake…"
                onChange={(e) => setMessage(e.target.value)} data-testid="input-holiday-message" />
            </label>
            </>)}

            {presetAvailable && pickedLine && (
            <div className="space-y-2 rounded-md border border-primary/40 bg-primary/5 p-3" data-testid="holiday-preset-voice">
              <p className="text-xs"><span className="font-semibold">Already recorded</span> in a {recordedGroupFor(pickedLine) === "sentimental" ? "warm" : "playful"} voice. Ready instantly · {voiceCredits ? `${voiceCredits} credits` : "Free"}.</p>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium">
                  {presetNames[recordedGroupFor(pickedLine)].find((v) => v.key === presetKey)?.name ?? "Female"} · {voiceCredits ? `${voiceCredits} credits` : "Free"}
                </span>
                <Button type="button" size="sm" variant="outline" onClick={() => void togglePresetPreview()} disabled={presetLoading} data-testid="button-preset-preview">
                  {presetLoading ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : previewing ? <Pause className="mr-1 h-3.5 w-3.5" /> : <Play className="mr-1 h-3.5 w-3.5" />}
                  {presetLoading ? "Getting it ready…" : previewing ? "Stop" : "Hear it"}
                </Button>
              </div>
              <details key={pickedLine.id} className="rounded-md border border-border/60 bg-background/50 px-2.5 py-2" data-testid="details-preset-alternatives">
                <summary className="cursor-pointer text-xs font-semibold">Change voice (uses credits)</summary>
                <div className="space-y-2 pt-2">
                  <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Ready-made voice">
                    {presetNames[recordedGroupFor(pickedLine)].filter((v) => v.key !== DEFAULT_PRESET_VOICE_KEY).map((v) => (
                      <Button key={v.key} type="button" size="sm" role="radio" aria-checked={!customVoice && presetKey === v.key} variant={!customVoice && presetKey === v.key ? "default" : "outline"}
                        onClick={() => { previewRef.current?.pause(); setPreviewing(false); setPresetKey(v.key); setCustomVoice(false); }}
                        data-testid={`button-preset-voice-${v.key}`}>{v.name} ({HOLIDAY_ALTERNATE_PRESET_VOICE_CREDITS} credits)</Button>
                    ))}
                    <Button type="button" size="sm" variant={customVoice ? "default" : "outline"}
                      onClick={() => { previewRef.current?.pause(); setPreviewing(false); setCustomVoice(true); }}
                      data-testid="button-preset-custom">Choose an AI voice ({HOLIDAY_AI_VOICE_CREDITS} credits)</Button>
                  </div>
                  {customVoice && (
                    <div className="flex flex-wrap items-center gap-2">
                      <select aria-label="Voice" value={voiceId} onChange={(e) => { previewRef.current?.pause(); setPreviewing(false); setVoiceId(e.target.value); }}
                        className="h-9 min-w-[12rem] flex-1 rounded-md border border-border/60 bg-background px-2 text-sm" data-testid="select-holiday-voice">
                        {voices.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
                      </select>
                      <Button type="button" size="sm" variant="outline" onClick={togglePreview} disabled={!voiceId}>
                        {previewing ? <Pause className="mr-1 h-3.5 w-3.5" /> : <Play className="mr-1 h-3.5 w-3.5" />} {previewing ? "Stop" : "Hear voice"}
                      </Button>
                    </div>
                  )}
                  {customVoice && <button type="button" className="text-[11px] text-primary underline" onClick={() => { previewRef.current?.pause(); setPreviewing(false); setPresetKey(DEFAULT_PRESET_VOICE_KEY); setCustomVoice(false); }}
                    data-testid="button-preset-back">Use the free ready-made recording</button>}
                </div>
              </details>
            </div>
            )}

            {voiceMode === "ai" && !presetAvailable && (
            <div className="flex flex-wrap items-center gap-2">
              <select aria-label="Voice" value={voiceId} onChange={(e) => { previewRef.current?.pause(); setPreviewing(false); setVoiceId(e.target.value); }}
                className="h-9 min-w-[12rem] flex-1 rounded-md border border-border/60 bg-background px-2 text-sm" data-testid="select-holiday-voice">
                {voices.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
              </select>
              <Button type="button" size="sm" variant="outline" onClick={togglePreview} disabled={!voiceId}>
                {previewing ? <Pause className="mr-1 h-3.5 w-3.5" /> : <Play className="mr-1 h-3.5 w-3.5" />} {previewing ? "Stop" : "Hear voice"}
              </Button>
            </div>
            )}

            {recordMode && visitor && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/60 p-3 text-xs" data-testid="panel-own-voice-signup">
                <span>Recording your own voice needs a free account. Your card so far is kept, and you can record right after.</span>
                <Button type="button" size="sm" variant="outline" onClick={() => void continueToSignUp(false)}>Sign up free</Button>
              </div>
            )}
            {recordMode && !visitor && (
              <OwnVoice mode={ownMode} script={message} maxSec={HOLIDAY_RECORDING_MAX_SEC} upload={uploadFile} value={ownTake} onChange={setOwnTake} />
            )}

            <p className="text-[11px] text-muted-foreground" data-testid="text-holiday-cost">
              {recordMode
                ? `Your own voice adds ${HOLIDAY_RECORDED_VOICE_CREDITS} credits, captions included${cardCredits ? `; this card uses ${cardCredits + HOLIDAY_RECORDED_VOICE_CREDITS} credits in all` : ""}. Your recording plays over the photos, with the holiday music underneath.`
                : usingPreset
                ? `The ready-made voice costs ${voiceCredits} credits${subtitlesAllowed ? " · subtitles included" : ""}.${cardCredits ? ` This card uses ${totalCredits} credits in all.` : " Only the voice uses credits."} Edit the message to have any voice read your own words.`
                : withVoice
                ? `${chars}/${HOLIDAY_MESSAGE_MAX} characters · the voice costs ${voiceCredits} credits${subtitlesAllowed ? " · subtitles included" : ""}.${cardCredits ? ` This card uses ${totalCredits} credits in all.` : " Only the voice uses credits."}`
                : cardCredits ? `Music only: your card plays with holiday music and uses ${cardCredits} credits.` : voiceMode === "none" ? "Music only: your card plays with holiday music and uses no credits." : "Write a message and pick a voice to hear it read aloud."}
            </p>
          </section>

          <p className="text-xs text-muted-foreground" data-testid="text-holiday-sizes">
            {status?.paid
              ? "You'll get two downloads: 720p, the right size for email and sharing, and HD 1080p, which is sharper but may be too large to email. To text a card, send the share link."
              : "Your card is 720p, the right size for email and sharing. Plans add an HD 1080p download too. To text a card, send the share link."}
          </p>

          {problems.length > 0 && (
            <ul className="list-disc pl-5 text-xs text-amber-300" data-testid="list-holiday-problems">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button size="lg" className="rounded-full" onClick={() => void create()} disabled={!!busy || uploading > 0 || problems.length > 0} data-testid="button-holiday-create">
              {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> {busy}</> : <><Sparkles className="mr-2 h-4 w-4" /> Create my card</>}
            </Button>
            {(themeLocked || usedUp) && <Link href="/pricing" className="text-sm font-semibold text-primary underline">See plans and credit packs</Link>}
          </div>
          {visitor && (
            <p className="text-xs text-muted-foreground" data-testid="text-holiday-visitor-create">
              Next you'll make a free account (takes a few seconds), then your card is made right away. Your photos stay on this device until then.
            </p>
          )}
        </div>

        <aside id="holiday-preview" className="space-y-3 scroll-mt-20">
          <h2 className="text-sm font-semibold">Preview</h2>
          <CardPreview theme={theme} kind="intro" headline={headline || HOLIDAY_LOOKS[theme].headline} sub={from.trim() ? `from ${from.trim()}` : ""} portrait={portrait} bg={background} photo={bgPhoto} />
          <p className="text-center text-[11px] text-muted-foreground">Your photos play here, with music{withVoice || usingPreset || (recordMode && ownTake) ? " and your message" : ""}.</p>
          <CardPreview theme={theme} kind="outro" headline={closing || HOLIDAY_LOOKS[theme].closing} sub={from.trim() ? `Love, ${from.trim()}` : ""} site={siteTag} portrait={portrait} bg={background} photo={bgPhoto} />
        </aside>
      </div>
      <div className="mt-6 space-y-3">
        <CardCostTable paid={!!status?.paid} firstFree={visitor || !!status?.firstFree} />
        <details className="rounded-lg border border-border/60 px-3 py-2">
          <summary className="cursor-pointer text-sm font-semibold">How it works</summary>
          <div className="pt-3"><CardHowItWorks where="card_page" /></div>
        </details>
        <details className="rounded-lg border border-border/60 px-3 py-2">
          <summary className="cursor-pointer text-sm font-semibold">See an 18-second example</summary>
          <div className="max-w-xs pt-3"><CardExampleVideo where="landing" /></div>
        </details>
      </div>
    </div>
  );
}
