import { useEffect, useRef, useState } from "react";
import { ConfirmEmailPanel } from "@/components/ConfirmEmailPanel";
import { useRoute, useLocation, Link } from "wouter";
import { useAuth } from "@/hooks/useAuth";
import { SAMPLE_LYRICS } from "@/lib/sampleLyrics";
import { MAX_LYRICS_LENGTH } from "@/lib/lyricLimits";
import {
  GENERATED_IMAGE_CREDITS_PER_VISUAL,
  LYRIC_ALIGN_COST,
  LYRIC_OVERLAY_COST,
} from "@/lib/creditPricing";
import {
  getGenerationTimeEstimate,
  getRemainingEstimate,
  getRemixTimeEstimate,
  type JobTimeEstimate,
} from "@/lib/jobEstimates";
import { Tooltip as UiTooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useGetJob, getGetJobQueryKey, type Job } from "@workspace/api-client-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Loader2, Music, CheckCircle2, AlertCircle, ArrowLeft,
  Play, RefreshCw, Download, ExternalLink, Clock,
  AudioWaveform, Clapperboard, Scissors, Sparkles, RotateCcw, Info,
  WifiOff, Wifi, Plus, Link2, Check, ShieldAlert, Mail, Send,
  TriangleAlert, X, ImageIcon,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import SocialExportsPanel from "@/components/SocialExportsPanel";
import LipSyncPanel from "@/components/LipSyncPanel";
import ReferEarnCard from "@/components/ReferEarnCard";
import GenerationFiller from "@/components/GenerationFiller";
import GenerationStoryboard from "@/components/GenerationStoryboard";
import { PhotoAnimationDialog } from "@/components/PhotoAnimationDialog";
import { FirstResultNextSteps } from "@/components/FirstResultNextSteps";
import { PhotoNextActions } from "@/components/PhotoNextActions";
import { shouldShowVideoScenePreviews } from "@/lib/jobStatusDisplay";
import { trackEvent } from "@/lib/analytics";
import { storyHandoffUrl } from "@/lib/photoAnimation";

const TERMINAL_STATUSES = new Set(["ready", "failed"]);

type ImagePackAsset = {
  id: string;
  jobId: string;
  assetIndex: number;
  objectPath: string;
  prompt: string;
};

const STAGES = [
  {
    key: "pending_approval",
    label: "Preparing",
    icon: ShieldAlert,
    description: "Getting your job ready to process…",
  },
  {
    key: "queued",
    label: "Queued",
    icon: Clock,
    description: "Waiting for a worker to pick up your job…",
  },
  {
    key: "analyzing",
    label: "Analysing",
    icon: AudioWaveform,
    description: "Decoding audio, detecting BPM, key, mood and song sections…",
  },
  {
    key: "generating",
    label: "Generating",
    icon: Clapperboard,
    description: "Creating AI video clips for each beat section…",
  },
  {
    key: "stitching",
    label: "Stitching",
    icon: Scissors,
    description: "Compositing clips, mixing audio and burning captions…",
  },
  {
    key: "ready",
    label: "Complete",
    icon: Sparkles,
    description: "Your beat-synced video is ready.",
  },
];

// Infer which clip is being generated from progressPercent (mirrors worker logic)
function inferClipProgress(
  status: string,
  pct: number,
  plan: {
    jobType?: string | null;
    numClips: number;
    completedClips?: number;
    timelineItems?: number;
    imageCount?: number;
    completedImages?: number;
  },
): string | null {
  if (plan.jobType === "editor_render") {
    if (status !== "generating" && status !== "stitching") return null;
    if ((plan.timelineItems ?? 0) <= 1) return "Rendering final video…";
    const completed = Math.min(
      plan.timelineItems ?? 1,
      Math.max(0, Math.floor(((pct - 25) / 55) * (plan.timelineItems ?? 1))),
    );
    return `Rendering timeline item ${Math.min((plan.timelineItems ?? 1), completed + 1)} of ${plan.timelineItems}…`;
  }
  if (plan.jobType === "image_pack") {
    if (status !== "generating") return null;
    const completed = Math.min(plan.numClips, Math.max(0, Math.floor(((pct - 5) / 90) * plan.numClips)));
    return `Creating image ${Math.min(plan.numClips, completed + 1)} of ${plan.numClips}…`;
  }
  if (status !== "generating") return null;
  if (
    (plan.imageCount ?? 0) > 0
    && (plan.completedImages ?? 0) < (plan.imageCount ?? 0)
    && pct < 30
  ) {
    const completed = Math.max(0, plan.completedImages ?? 0);
    return `Creating source image ${Math.min(plan.imageCount ?? 1, completed + 1)} of ${plan.imageCount}…`;
  }
  const n = Math.max(1, plan.numClips);
  if (plan.jobType === "remix") {
    const processed = Math.min(n - 1, Math.max(0, Math.floor(((pct - 10) / 60) * n)));
    return `Regenerating clip ${processed + 1} of ${n}…`;
  }
  const completed = Math.min(n, Math.max(0, plan.completedClips ?? 0));
  if (completed >= n) return "All scenes generated — preparing the final video…";
  return `Generating scene ${completed + 1} of ${n}…`;
}

function customerFailureMessage(message?: string | null): {
  headline: string;
  detail: string;
} {
  if (/strict source image inspection failed/i.test(message ?? "")) {
    return {
      headline: "One scene image needs to be replaced",
      detail: "A retained image could not be read. Inspect the storyboard to replace only that image; completed clips and credits for unfinished work are preserved.",
    };
  }
  if (/automated safety checks/i.test(message ?? "")) {
    return {
      headline: "A scene needs different wording",
      detail: message!,
    };
  }
  if (/source images/i.test(message ?? "")) {
    return {
      headline: "We couldn't create the scene images",
      detail: message!,
    };
  }
  if (/took too long/i.test(message ?? "")) {
    return {
      headline: "Generation timed out",
      detail: message!,
    };
  }
  return {
    headline: "We couldn't complete this generation",
    detail: message || "No credits were charged for unfinished work. Please start a new generation or contact support if it happens again.",
  };
}

function isAutoRetrying(msg: string | null | undefined): boolean {
  return /retry \d+\/\d+ in \d+m/.test(msg ?? "");
}

// Wall-clock elapsed since the job was created (ISO timestamp), ticking every
// second while active. Counting from job.createdAt (not page load) means the
// timer shows the true time the job has been running and survives refreshes.
function useElapsed(startIso: string | null | undefined, active: boolean): string {
  const getSecs = () => (startIso ? Math.max(0, Math.floor((Date.now() - new Date(startIso).getTime()) / 1000)) : 0);
  const [secs, setSecs] = useState(getSecs);
  useEffect(() => {
    setSecs(getSecs());
    if (!active || !startIso) return;
    const id = setInterval(() => setSecs(getSecs()), 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, startIso]);
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  if (m >= 60) {
    const h = Math.floor(m / 60);
    return `${h}h ${String(m % 60).padStart(2, "0")}m`;
  }
  return m > 0 ? `${m}m ${String(s).padStart(2, "0")}s` : `${s}s`;
}

/** Returns elapsed milliseconds since a given ISO timestamp, updating every 5 seconds. */
function useWallElapsedMs(startIso: string | null | undefined, active: boolean): number {
  const getMs = () => (startIso ? Math.max(0, Date.now() - new Date(startIso).getTime()) : 0);
  const [ms, setMs] = useState(getMs);
  useEffect(() => {
    if (!active || !startIso) { setMs(0); return; }
    setMs(getMs());
    const id = setInterval(() => setMs(getMs()), 5000);
    return () => clearInterval(id);
  }, [active, startIso]);
  return ms;
}

function finiteNumber(value: unknown): number {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : 0;
}

function estimateForJob(job: Job): JobTimeEstimate {
  const manifest = job.manifest ?? {};
  const jobType = job.jobType ?? "ai_video";
  if (jobType === "editor_render") {
    const segments = Array.isArray(manifest.segments) ? manifest.segments : [];
    const durationSeconds = segments.reduce((sum, segment) => {
      const duration = Math.max(0, finiteNumber(segment.durationSec));
      if (segment.kind !== "video") return sum + duration;
      const minimumKept = Math.min(0.3, duration);
      const maximumTrim = Math.max(0, duration - minimumKept);
      const front = Math.min(Math.max(0, finiteNumber(segment.trimStart)), maximumTrim);
      const back = Math.min(Math.max(0, finiteNumber(segment.trimEnd)), Math.max(0, maximumTrim - front));
      return sum + Math.max(minimumKept, duration - front - back);
    }, 0);
    const transition = manifest.transition;
    return getRemixTimeEstimate({
      durationSeconds,
      segmentCount: segments.length,
      resolution: manifest.resolution ?? job.resolution,
      hasTransition: transition?.type != null && transition.type !== "none",
      hasKaraoke: typeof manifest.lyricsText === "string" && manifest.lyricsText.trim().length > 0,
    });
  }

  if (jobType === "remix") {
    const clipIndexes = Array.isArray(manifest.clipIndexes) ? manifest.clipIndexes : [];
    const selectedClips = Math.max(1, clipIndexes.length);
    const estimate = getGenerationTimeEstimate(
      String(selectedClips * 10),
      job.aiProvider,
      job.resolution,
    );
    return { ...estimate, unitCount: selectedClips };
  }

  return getGenerationTimeEstimate(
    job.requestedDuration,
    job.aiProvider,
    job.resolution,
    finiteNumber(job.audioAnalysis?.durationSeconds) || null,
    manifest.generationMode === "narrative" ? "narrative" : "montage",
  );
}

/**
 * Returns the "taking too long" warning threshold in milliseconds based on the
 * requested video duration.
 *
 * - "full" / 90 s / 120 s → 25 min  (long-video tier)
 * - Shorter durations scale proportionally from the 90 s tier down to a 5 min floor
 *   so that a 30 s job doesn't wait 25 minutes before surfacing a warning.
 */
function getThresholdMs(requestedDuration: string | null | undefined): number {
  const LONG_MIN = 25;
  const FLOOR_MIN = 5;
  const LONG_TIER_SEC = 90;
  if (!requestedDuration || requestedDuration === "full") {
    return LONG_MIN * 60_000;
  }
  const durSec = parseInt(requestedDuration, 10);
  if (isNaN(durSec) || durSec <= 0) return LONG_MIN * 60_000;
  if (durSec >= LONG_TIER_SEC) return LONG_MIN * 60_000;
  const minutes = Math.max(FLOOR_MIN, Math.round((LONG_MIN * durSec) / LONG_TIER_SEC));
  return minutes * 60_000;
}

export default function JobStatus() {
  const [match, params] = useRoute("/jobs/:id");
  const id = params?.id;
  const [, setLocation] = useLocation();
  const { user, isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const queryClient = useQueryClient();

  const sseRef = useRef<EventSource | null>(null);
  const [sseConnected, setSseConnected] = useState(false);
  const [copied, setCopied] = useState(false);
  const [warningDismissed, setWarningDismissed] = useState(false);
  const [isCanceling, setIsCanceling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [selectedReviewScenes, setSelectedReviewScenes] = useState<number[]>([]);
  const [replacementPrompts, setReplacementPrompts] = useState<Record<number, string>>({});
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewMessage, setReviewMessage] = useState<string | null>(null);
  const [retryingWithRetainedImages, setRetryingWithRetainedImages] = useState(false);
  const [retainedImageRetryError, setRetainedImageRetryError] = useState<string | null>(null);
  const [animationAsset, setAnimationAsset] = useState<ImagePackAsset | null>(null);

  useEffect(() => {
    setWarningDismissed(false);
    setIsCanceling(false);
    setCancelError(null);
    setRetryingWithRetainedImages(false);
    setRetainedImageRetryError(null);
  }, [id]);

  const { data: job, isLoading } = useGetJob(id as string, {
    query: {
      enabled: isAuthenticated && !!id,
      queryKey: getGetJobQueryKey(id as string),
      refetchInterval: (query) => {
        const s = query.state.data?.status;
        if (!s || TERMINAL_STATUSES.has(s)) return false;
        return sseConnected ? false : 3000;
      },
    },
  });
  const imageFirstEnabled =
    (job?.manifest as { imageFirstVersion?: number } | null | undefined)?.imageFirstVersion === 1;
  const { data: imagePackAssetsData } = useQuery<{ assets: ImagePackAsset[] }>({
    queryKey: ["image-pack-assets", id],
    enabled:
      isAuthenticated
      && !!id
      && (job?.jobType === "image_pack" || imageFirstEnabled),
    queryFn: async () => {
      const response = await fetch(`/api/image-assets?jobId=${encodeURIComponent(id!)}&limit=60`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to load generated images");
      return response.json();
    },
    refetchInterval:
      job && !TERMINAL_STATUSES.has(job.status ?? "")
        ? 2500
        : false,
  });
  const { data: galleryImagesData } = useQuery<{ assets: ImagePackAsset[] }>({
    queryKey: ["image-review-gallery"],
    enabled: isAuthenticated && imageFirstEnabled,
    queryFn: async () => {
      const response = await fetch("/api/image-assets?limit=60", { credentials: "include" });
      if (!response.ok) throw new Error("Failed to load generated image gallery");
      return response.json();
    },
  });

  useEffect(() => {
    if (!isAuthenticated || !id) return;
    const es = new EventSource(`/api/jobs/${id}/events`, { withCredentials: true });
    sseRef.current = es;
    es.onopen = () => setSseConnected(true);
    es.onmessage = (evt) => {
      try {
        const updated = JSON.parse(evt.data);
        // Merge instead of replace so REST-provided fields like videoUrl are not lost
        queryClient.setQueryData(getGetJobQueryKey(id), (old: unknown) =>
          old && typeof old === "object" ? { ...(old as object), ...updated } : updated
        );
        queryClient.invalidateQueries({ queryKey: ["image-pack-assets", id] });
        if (TERMINAL_STATUSES.has(updated.status)) { es.close(); setSseConnected(false); }
      } catch {}
    };
    es.onerror = () => { es.close(); setSseConnected(false); };
    return () => { es.close(); setSseConnected(false); };
  }, [isAuthenticated, id, queryClient]);

  useEffect(() => {
    if (!isAuthLoading && !isAuthenticated) {
      const returnTo = encodeURIComponent(window.location.pathname + window.location.search);
      setLocation(`/login?from=${returnTo}`);
    }
  }, [isAuthenticated, isAuthLoading, setLocation]);

  const durVal = job?.requestedDuration;
  const jobIsActive = !!(job && !TERMINAL_STATUSES.has(job.status ?? ""));
  const activeStartedAt =
    job?.status === "queued"
      ? job.createdAt
      : job?.claimedAt ?? job?.createdAt;
  const elapsed = useElapsed(activeStartedAt, jobIsActive);
  const wallElapsedMs = useWallElapsedMs(
    activeStartedAt,
    jobIsActive,
  );
  const staleElapsedMs = useWallElapsedMs(job?.updatedAt, jobIsActive);
  const jobEstimate = job
    ? estimateForJob(job)
    : getGenerationTimeEstimate("10");
  const thresholdMs = Math.max(
    getThresholdMs(durVal),
    Math.round(jobEstimate.maximumSeconds * 1.15 * 1000),
  );
  const staleThresholdMs = Math.min(
    5 * 60 * 1000,
    Math.max(2 * 60 * 1000, Math.round(jobEstimate.maximumSeconds * 0.15 * 1000)),
  );
  const showSlowWarning =
    jobIsActive &&
    !warningDismissed &&
    wallElapsedMs >= thresholdMs &&
    staleElapsedMs >= staleThresholdMs;

  if (isAuthLoading || !isAuthenticated || !id) return null;

  if (isLoading && !job) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100vh-4rem)]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!job) {
    return (
      <div className="container mx-auto px-4 py-12 text-center">
        <AlertCircle className="h-10 w-10 text-muted-foreground mx-auto mb-4" />
        <h1 className="text-2xl font-bold mb-2">Job not found</h1>
        <p className="text-muted-foreground mb-6">This job may have been deleted or the link is incorrect.</p>
        <Button variant="outline" onClick={() => setLocation("/dashboard")}>Back to Dashboard</Button>
      </div>
    );
  }

  const isComplete = job.status === "ready";
  const isFailed = job.status === "failed";
  const autoRetrying = isFailed && isAutoRetrying(job.errorMessage);
  const isActive = !isComplete && !isFailed;
  const displayPercent = isComplete ? 100 : Math.max(0, Math.min(100, job.progressPercent ?? 0));
  const remainingEstimate =
    isActive && job.status !== "queued"
      ? getRemainingEstimate(jobEstimate, displayPercent)
      : null;

  const currentStageIdx = STAGES.findIndex((s) => s.key === job.status);
  const currentStage = STAGES[currentStageIdx] ?? STAGES[0];

  const analysis = job.audioAnalysis as Record<string, unknown> | null | undefined;
  const analysisBpm = typeof analysis?.bpm === "number" ? analysis.bpm : null;
  const analysisMood = typeof analysis?.mood === "string" ? analysis.mood : null;
  // No-audio (prompt-only) jobs store a NULL audio source in the DB ("none"
  // isn't a valid enum value) — detect by the absence of any audio source.
  const jobAudio = job as {
    audioSourceType?: string | null;
    audioObjectPath?: string | null;
    audioSourceUrl?: string | null;
  };
  const noAudioJob =
    (!jobAudio.audioSourceType || jobAudio.audioSourceType === "none") &&
    !jobAudio.audioObjectPath &&
    !jobAudio.audioSourceUrl;
  const errInfo = customerFailureMessage(job.errorMessage);

  // Creator Studio renders one final output video regardless of its timeline size.
  const isRemixJob = job.jobType === "editor_render";
  const isClipRemixJob = job.jobType === "remix";
  const isImagePackJob = job.jobType === "image_pack";
  const isGenerateJob =
    job.jobType === "ai" ||
    job.jobType == null ||
    job.jobType === "ai_video";
  const manifest = job.manifest ?? {};
  const imageFirstVideoJob = isGenerateJob && manifest.imageFirstVersion === 1;
  const storyboard = manifest.storyboard;
  const bundledLipSyncChildId =
    typeof manifest.bundledLipSyncChildId === "string"
      ? manifest.bundledLipSyncChildId
      : null;
  const timelineItems = Array.isArray(manifest.segments) ? manifest.segments.length : 0;
  const selectedRemixClips = Array.isArray(manifest.clipIndexes) ? manifest.clipIndexes.length : 0;
  const previewClips = job.previewClips ?? {};
  // AI jobs use the server's authoritative scene plan. Other job types fall
  // back to the duration-aware estimate used by the progress model.
  const serverScenePlan = (job as { scenePlan?: { numClips?: number } }).scenePlan;
  const completedClipIndexes = Object.keys(previewClips)
    .map(Number)
    .filter((index) => Number.isInteger(index) && index >= 0);
  const completedClips = completedClipIndexes.length;
  const standaloneImagePackCount =
    isImagePackJob &&
    manifest.imagePack &&
    typeof manifest.imagePack === "object" &&
    typeof (manifest.imagePack as { imageCount?: unknown }).imageCount === "number"
      ? (manifest.imagePack as { imageCount: number }).imageCount
      : 1;
  const storyboardImageCount =
    storyboard && Array.isArray(storyboard.shots)
      ? storyboard.shots.length
      : 0;
  const visualImageCount = isImagePackJob
    ? Math.max(1, standaloneImagePackCount)
    : imageFirstVideoJob
      ? Math.max(1, storyboardImageCount)
      : 0;
  const imagePackAssets = (imagePackAssetsData?.assets ?? [])
    .sort((a, b) => a.assetIndex - b.assetIndex);
  const imagePackAspectRatio = job.aspectRatio === "16:9" ? "16:9" : "9:16";
  const imagePackAssetByIndex = new Map(
    imagePackAssets.map((asset) => [asset.assetIndex, asset]),
  );
  const imageReview = (manifest as {
    imageReview?: {
      phase?: string;
      revision?: number;
      scenes?: Record<string, {
        index: number;
        canonicalPath?: string;
        revision: number;
        source: string;
        prompt: string;
        status?: "ready" | "failed" | "pending" | "uncertain";
        errorMessage?: string;
      }>;
      pendingReplacements?: Record<string, { index: number; prompt: string; credits: number }>;
    };
  }).imageReview;
  const isReviewingImages = imageFirstVideoJob && imageReview?.phase === "awaiting_approval";
  const reviewScenes = Object.values(imageReview?.scenes ?? {}).sort((a, b) => a.index - b.index);
  const hasCompleteRetainedImageSet =
    reviewScenes.length > 0
    && reviewScenes.every((scene) =>
      Boolean(scene.canonicalPath)
      && (scene.status === undefined || scene.status === "ready")
    );
  const hasSpecialRetainedImageFailure =
    /duplicate source image content at positions \d+ and \d+|strict source image inspection failed/i.test(
      job.errorMessage ?? "",
    );
  const canRetryWithRetainedImages =
    isFailed
    && imageFirstVideoJob
    && manifest.bundledLipSyncEnabled !== true
    && (
      (manifest.refunded !== true && hasCompleteRetainedImageSet)
      || (
        manifest.refunded === true
        && Number(manifest.imageFirstRefundedCredits ?? 0) > 0
        && (hasCompleteRetainedImageSet || hasSpecialRetainedImageFailure)
      )
    );
  const hasUnreadableSourceFailure =
    /strict source image inspection failed/i.test(job.errorMessage ?? "");
  const pendingReviewIndexes = new Set(
    Object.values(imageReview?.pendingReplacements ?? {}).map((pending) => pending.index),
  );
  const missingReviewScenes = reviewScenes.filter(
    (scene) => !scene.canonicalPath || (scene.status !== undefined && scene.status !== "ready"),
  );
  const blockedReviewIndexes = new Set(
    reviewScenes
      .filter((scene) => scene.status === "pending" || scene.status === "uncertain")
      .map((scene) => scene.index),
  );
  const replaceableSelectedReviewCount = selectedReviewScenes
    .filter((index) => !blockedReviewIndexes.has(index))
    .length;
  const selectedReplacementCost = selectedReviewScenes
    .filter((index) => !blockedReviewIndexes.has(index))
    .reduce((total, index) => {
      const scene = imageReview?.scenes?.[String(index)];
      const isUnreadableStoredImage =
        scene?.status === "failed"
        && scene.errorMessage?.startsWith("This stored image could not be read.");
      return total + (isUnreadableStoredImage ? 0 : GENERATED_IMAGE_CREDITS_PER_VISUAL);
    }, 0);
  const reviewGallery = galleryImagesData?.assets ?? [];
  const imageSourceLabel: Record<string, string> = {
    original_generation: "Original generation",
    regenerated: "Regenerated from edited prompt",
    generated_gallery: "Generated gallery",
    local_upload: "Local upload",
  };
  const submitReviewRequest = async (path: string, body: unknown): Promise<boolean> => {
    setReviewBusy(true);
    setReviewMessage(null);
    try {
      const response = await fetch(`/api/jobs/${id}/image-review/${path}`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Image review update failed");
      await queryClient.invalidateQueries({ queryKey: getGetJobQueryKey(id as string) });
      await queryClient.invalidateQueries({ queryKey: ["image-pack-assets", id] });
      setSelectedReviewScenes([]);
      setReviewMessage("Saved. Your storyboard is still paused until you approve all images.");
      return true;
    } catch (error) {
      setReviewMessage(error instanceof Error ? error.message : "Image review update failed");
      return false;
    } finally {
      setReviewBusy(false);
    }
  };
  const retryWithRetainedImages = async (): Promise<void> => {
    if (!id || retryingWithRetainedImages) return;
    setRetryingWithRetainedImages(true);
    setRetainedImageRetryError(null);
    try {
      const response = await fetch(`/api/jobs/${id}/retry`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error ?? "This job could not be reopened.");
      }
      queryClient.setQueryData(getGetJobQueryKey(id), data);
      await queryClient.invalidateQueries({ queryKey: getGetJobQueryKey(id) });
      await queryClient.invalidateQueries({ queryKey: ["image-pack-assets", id] });
      const reopenedScenes = Object.values(
        (data.manifest as {
          imageReview?: {
            scenes?: Record<string, {
              index: number;
              status?: string;
            }>;
          };
        } | undefined)?.imageReview?.scenes ?? {},
      );
      setSelectedReviewScenes(
        reopenedScenes
          .filter((scene) => scene.status === "failed")
          .map((scene) => scene.index),
      );
      const recoveryScenes = Array.isArray(data.recoveryScenes)
        ? data.recoveryScenes.filter((scene: unknown): scene is number => Number.isInteger(scene))
        : [];
      setReviewMessage(
        recoveryScenes.length > 0
          ? `${recoveryScenes.length === 1 ? `Scene ${recoveryScenes[0]}` : `Scenes ${recoveryScenes.join(", ")}`} could not be read. Upload an image, choose one from your gallery, or generate a free replacement, then approve the storyboard to resume.`
          : "The duplicate scene is being regenerated automatically. Review the replacement when it finishes, then approve the storyboard to resume video creation.",
      );
    } catch (error) {
      setRetainedImageRetryError(
        error instanceof Error ? error.message : "This job could not be reopened.",
      );
    } finally {
      setRetryingWithRetainedImages(false);
    }
  };
  const requestReplacements = () => {
    const scenes = selectedReviewScenes
      .filter((index) => !blockedReviewIndexes.has(index))
      .map((index) => ({
      index,
      prompt: replacementPrompts[index] || imageReview?.scenes?.[String(index)]?.prompt || "",
      }));
    if (scenes.length === 0) {
      setReviewMessage("Choose a failed scene or a scene with a completed image to regenerate.");
      return;
    }
    void submitReviewRequest("replacements", { scenes });
  };
  const chooseReviewSource = (index: number, source: "gallery" | "upload", value: string) => {
    void submitReviewRequest("source", source === "gallery"
      ? { index, source, imageAssetId: value }
      : { index, source, objectPath: value });
  };
  const uploadReviewImage = async (index: number, file: File | undefined) => {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 15 * 1024 * 1024) {
      setReviewMessage("Use a JPEG, PNG, or WebP image up to 15 MB.");
      return;
    }
    setReviewBusy(true);
    try {
      const response = await fetch("/api/storage/uploads/request-url", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: file.name, size: file.size, contentType: file.type }),
      });
      if (!response.ok) throw new Error("Could not prepare the image upload");
      const upload = await response.json();
      const put = await fetch(upload.uploadURL, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
      if (!put.ok) throw new Error("Image upload failed");
      await chooseReviewSource(index, "upload", upload.objectPath);
    } catch (error) {
      setReviewMessage(error instanceof Error ? error.message : "Image upload failed");
      setReviewBusy(false);
    }
  };
  const storyboardReferenceImages = imageFirstVideoJob
    ? Object.fromEntries(
        imagePackAssets.map((asset) => [
          asset.assetIndex,
          { objectPath: asset.objectPath, prompt: asset.prompt },
        ]),
      )
    : undefined;
  const numClips = isImagePackJob
    ? visualImageCount
    : isRemixJob
    ? 1
    : isClipRemixJob
      ? Math.max(1, selectedRemixClips)
      : Math.max(1, serverScenePlan?.numClips ?? jobEstimate.unitCount);
  const clipHint = inferClipProgress(job.status ?? "", displayPercent, {
    jobType: job.jobType,
    numClips,
    completedClips,
    timelineItems,
    imageCount: imageFirstVideoJob ? visualImageCount : undefined,
    completedImages: imageFirstVideoJob ? imagePackAssets.length : undefined,
  });
  // Never render fewer slots than scenes already received, even if an older
  // estimate or plan was stale.
  const knownClipIndexes = Object.keys(previewClips)
    .map((key) => Number.parseInt(key, 10))
    .filter((index) => !Number.isNaN(index));
  const highestKnownIndex = knownClipIndexes.length ? Math.max(...knownClipIndexes) : -1;
  const gridSlots = Math.max(numClips, highestKnownIndex + 1);
  const showScenePreviews = shouldShowVideoScenePreviews(
    job.jobType,
    job.status,
    gridSlots,
  );
  const currentJobId = job.id;

  function copyLink() {
    navigator.clipboard.writeText(window.location.href).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  async function stopGenerating() {
    if (!window.confirm("Stop generating this job? Work already completed may be kept, and unfinished work will be refunded according to the job's progress.")) {
      return;
    }

    setIsCanceling(true);
    setCancelError(null);
    try {
      const response = await fetch(`/api/jobs/${currentJobId}/cancel`, {
        method: "POST",
        credentials: "include",
      });
      const body = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) {
        throw new Error(body?.error ?? "Unable to stop this generation.");
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getGetJobQueryKey(currentJobId) }),
        queryClient.invalidateQueries({ queryKey: ["image-pack-assets", currentJobId] }),
      ]);
    } catch (error) {
      setCancelError(error instanceof Error ? error.message : "Unable to stop this generation.");
    } finally {
      setIsCanceling(false);
    }
  }

  return (
    <div className="container mx-auto px-4 py-8 max-w-4xl">
      <div className="flex items-center justify-between mb-6">
        <Link href="/dashboard">
          <Button variant="ghost" className="pl-0 text-muted-foreground hover:text-foreground">
            <ArrowLeft className="mr-2 h-4 w-4" /> Back
          </Button>
        </Link>
        <Button variant="outline" size="sm" onClick={copyLink} className="gap-2 text-muted-foreground">
          {copied ? <Check className="h-3.5 w-3.5 text-green-400" /> : <Link2 className="h-3.5 w-3.5" />}
          {copied ? "Copied!" : "Copy link"}
        </Button>
      </div>

      <div className="space-y-8">

        {/* ── Header ── */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight mb-2">
              {isComplete
                ? (isImagePackJob ? "Image Pack Ready" : "Video Ready")
                : isFailed && !autoRetrying
                  ? "Generation Failed"
                  : (isImagePackJob ? "Creating Image Pack" : "Processing Video")}
            </h1>
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-muted-foreground text-sm">
                Style: <span className="capitalize text-foreground font-medium">{job.style}</span>
              </span>
              {isActive && (
                sseConnected ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-mono text-green-400">
                    <Wifi className="h-3 w-3 shrink-0" />
                        {job.status === "queued" ? "Queued" : (isImagePackJob ? "Creating images" : "Processing")} · {elapsed}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs font-mono text-muted-foreground">
                    <WifiOff className="h-3 w-3 shrink-0" />
                     {job.status === "queued" ? "Queued" : (isImagePackJob ? "Creating images" : "Processing")} · {elapsed}
                  </span>
                )
              )}
              {analysis?.bpm != null && (
                <Badge variant="secondary" className="font-mono text-xs">{String(analysis.bpm)} BPM</Badge>
              )}
              {analysis?.mood != null && (
                <Badge variant="outline" className="capitalize text-xs">{String(analysis.mood)}</Badge>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isActive && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-2 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                disabled={isCanceling}
                onClick={stopGenerating}
                data-testid="button-stop-generating"
              >
                {isCanceling ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <X className="h-3.5 w-3.5" />
                )}
                {isCanceling
                  ? "Stopping…"
                  : isReviewingImages
                    ? "Cancel generation"
                    : "Stop generating"}
              </Button>
            )}
            <StatusBadge status={job.status ?? "queued"} autoRetrying={autoRetrying} />
          </div>
        </div>

        {cancelError && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-sm text-destructive"
          >
            {cancelError}
          </div>
        )}

        {/* Non-fatal notice: some clips were left out but the video still finished. */}
        {isComplete && job.errorMessage && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-300">
            {job.errorMessage}
          </div>
        )}

        {/* ── Active: progress card ── */}
        <AnimatePresence>
          {(isActive || autoRetrying) && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
            >
              <Card className="bg-card/50 border-border overflow-hidden">
                <CardContent className="pt-6 space-y-6">

                  {/* Animated progress bar */}
                  <div className="space-y-2">
                    <div className="flex justify-between text-sm font-medium">
                      <span className="text-muted-foreground">
                        {clipHint ?? currentStage?.label ?? job.status}
                      </span>
                      <span className="tabular-nums font-mono">{displayPercent}%</span>
                    </div>
                    <div className="relative h-3 rounded-full bg-secondary/60 overflow-hidden">
                      <motion.div
                        className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-primary via-accent to-primary bg-[length:200%_100%]"
                        animate={{
                          width: `${displayPercent}%`,
                          backgroundPosition: ["0% 50%", "100% 50%", "0% 50%"],
                        }}
                        transition={{
                          width: { duration: 0.6, ease: "easeOut" },
                          backgroundPosition: { duration: 3, repeat: Infinity, ease: "linear" },
                        }}
                      />
                      {/* shimmer overlay */}
                      <motion.div
                        className="absolute inset-y-0 w-20 bg-gradient-to-r from-transparent via-white/20 to-transparent"
                        animate={{ left: ["-10%", "110%"] }}
                        transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut", repeatDelay: 0.5 }}
                      />
                    </div>
                    {job.status === "queued" ? (
                      <div className="text-muted-foreground text-right text-xs tabular-nums">
                        {isImagePackJob ? "Your images will be saved to Creator Studio as they finish." : `Typical total time ${jobEstimate.label} once processing starts`}
                      </div>
                    ) : remainingEstimate ? (
                      <div className="text-muted-foreground text-right text-xs tabular-nums">
                        Typically {remainingEstimate.label} remaining · estimate updates as stages finish
                      </div>
                    ) : null}
                  </div>

                  {/* Stage timeline */}
                  <div className="relative">
                    {/* connector line */}
                    <div className="absolute top-4 left-[10%] right-[10%] h-0.5 bg-border/60 -z-0" />
                    <div className="flex items-start justify-between">
                      {STAGES.filter((s) => s.key !== "queued").map((stage, i) => {
                        const stageIdx = STAGES.findIndex((s) => s.key === stage.key);
                        const done = currentStageIdx > stageIdx;
                        const active = stage.key === job.status;
                        const Icon = stage.icon;
                        return (
                          <div key={stage.key} className="flex flex-col items-center gap-2 flex-1 z-10">
                            <div
                              className={`h-8 w-8 rounded-full flex items-center justify-center border-2 transition-all duration-500 ${
                                done
                                  ? "bg-primary border-primary text-primary-foreground"
                                  : active
                                    ? "bg-card border-primary text-primary shadow-[0_0_12px_hsl(var(--primary)/0.4)]"
                                    : "bg-card border-border text-muted-foreground"
                              }`}
                            >
                              {done ? (
                                <CheckCircle2 className="h-4 w-4" />
                              ) : active ? (
                                <motion.div
                                  animate={{ rotate: 360 }}
                                  transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
                                >
                                  <Icon className="h-3.5 w-3.5" />
                                </motion.div>
                              ) : (
                                <Icon className="h-3.5 w-3.5" />
                              )}
                            </div>
                            <span
                              className={`text-[10px] text-center leading-tight font-medium ${
                                active ? "text-foreground" : done ? "text-primary" : "text-muted-foreground"
                              }`}
                            >
                              {stage.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Active stage description */}
                  <AnimatePresence mode="wait">
                    <motion.p
                      key={job.status}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      className="text-xs text-muted-foreground text-center pb-1"
                    >
                      {autoRetrying
                        ? "Automatically retrying after a transient error…"
                        : currentStage?.description}
                    </motion.p>
                  </AnimatePresence>

                  {isGenerateJob && isActive && (
                    storyboard ? (
                      <GenerationStoryboard
                        storyboard={storyboard}
                        completedClipIndexes={completedClipIndexes}
                        status={job.status ?? "queued"}
                        bpm={analysisBpm}
                        mood={analysisMood}
                        referenceImages={storyboardReferenceImages}
                        aspectRatio={imagePackAspectRatio}
                      />
                    ) : (
                      <GenerationFiller />
                    )
                  )}

                  {/* ── Live scene previews: each clip appears here the moment it
                      finishes rendering, well before the final stitch. ── */}
                  {showScenePreviews && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-mono uppercase tracking-wide text-muted-foreground">
                        <Clapperboard className="h-3.5 w-3.5" />
                        {isRemixJob ? "Final video" : "Storyboard"}
                        <span className="text-muted-foreground/60">
                          {Object.keys(previewClips).length}/{gridSlots}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
                        {Array.from({ length: gridSlots }).map((_, i) => {
                          const clipUrl = previewClips[String(i)];
                          // Generation (new clips being created) is done once the
                          // job has moved past "generating" -- any slot still
                          // empty at that point won't ever fill in, so it reads
                          // as unavailable instead of an endless loading shimmer.
                          const generationComplete = job.status !== "generating";
                          const cardState: "ready" | "loading" | "unavailable" = clipUrl
                            ? "ready"
                            : generationComplete
                              ? "unavailable"
                              : "loading";
                          return (
                            <div
                              key={i}
                              className="relative aspect-video rounded-md overflow-hidden border border-border bg-secondary/40"
                              aria-label={`Scene ${i + 1} of ${gridSlots}: ${cardState}`}
                            >
                              {cardState === "ready" ? (
                                <motion.video
                                  initial={{ opacity: 0, scale: 1.03 }}
                                  animate={{ opacity: 1, scale: 1 }}
                                  transition={{ duration: 0.4 }}
                                  src={clipUrl}
                                  className="h-full w-full object-cover"
                                  muted
                                  loop
                                  playsInline
                                  autoPlay
                                />
                              ) : cardState === "unavailable" ? (
                                <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-secondary/60">
                                  <X className="h-3.5 w-3.5 text-muted-foreground/40" />
                                  <span className="text-[10px] font-mono text-muted-foreground/40">
                                    {i + 1}
                                  </span>
                                </div>
                              ) : (
                                <div className="absolute inset-0 flex items-center justify-center">
                                  <motion.div
                                    className="absolute inset-0 bg-gradient-to-r from-transparent via-white/5 to-transparent"
                                    animate={{ x: ["-100%", "100%"] }}
                                    transition={{ duration: 1.6, repeat: Infinity, ease: "linear" }}
                                  />
                                  <span className="text-[10px] font-mono text-muted-foreground/50">
                                    {i + 1}
                                  </span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* ── Slow-job warning ── */}
                  <AnimatePresence>
                    {showSlowWarning && (
                      <motion.div
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        className="rounded-lg border border-yellow-500/30 bg-yellow-500/10 px-4 py-3 flex items-start gap-3"
                      >
                        <TriangleAlert className="h-4 w-4 text-yellow-400 shrink-0 mt-0.5" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-yellow-300 leading-snug">
                            Taking longer than expected
                          </p>
                          <p className="text-xs text-yellow-400/80 mt-0.5 leading-relaxed">
                            This has exceeded the usual range and hasn't reported fresh progress
                            recently. It may still finish, but if it remains stuck,{" "}
                            <a
                              href="mailto:support@aibeatSync.com"
                              className="underline underline-offset-2 hover:text-yellow-300 transition-colors"
                            >
                              contact support
                            </a>{" "}
                            and we'll look into it.
                          </p>
                        </div>
                        <button
                          onClick={() => setWarningDismissed(true)}
                          className="text-yellow-400/60 hover:text-yellow-300 transition-colors shrink-0 mt-0.5"
                          aria-label="Dismiss warning"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </CardContent>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>

        {(isImagePackJob || isReviewingImages) && (
          <Card className="overflow-hidden border-primary/20 bg-card/60">
            <CardHeader className="border-b border-border/60 pb-4">
              <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                <ImageIcon className="h-4 w-4 text-primary" />
                {isImagePackJob ? "Generated images" : "Source images"}
                <Badge variant="secondary" className="font-mono">
                  {imagePackAssets.length}/{visualImageCount}
                </Badge>
                <Badge variant="outline" className="font-mono">
                  {imagePackAspectRatio}
                </Badge>
              </CardTitle>
              <p className="text-sm text-muted-foreground">
                {isImagePackJob
                  ? isActive
                    ? "Each finished image appears here immediately while the remaining images are created."
                    : isFailed
                      ? "Images that finished successfully remain available for Creator Studio."
                      : "Your completed images are ready to arrange in Creator Studio."
                  : isReviewingImages
                    ? "Review every source image, regenerate any scene, or use another image before creating the video."
                    : ""}
              </p>
            </CardHeader>
            <CardContent className="pt-5">
            {isReviewingImages && (
              <div className="mb-6 rounded-xl border border-primary/40 bg-primary/5 p-4 shadow-[0_0_30px_-20px_hsl(var(--primary))]">
                <div className="mb-4 grid gap-2 sm:grid-cols-3">
                  {[
                    ["1", "Paused before animation"],
                    ["2", "Review or regenerate images"],
                    ["3", "Approve and create video"],
                  ].map(([step, label]) => (
                    <div key={step} className="flex items-center gap-2 rounded-lg border border-border/70 bg-background/60 px-3 py-2 text-xs">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
                        {step}
                      </span>
                      <span className="font-medium">{label}</span>
                    </div>
                  ))}
                </div>
                <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-semibold">
                      {missingReviewScenes.length > 0
                        ? `${missingReviewScenes.length} scene${missingReviewScenes.length === 1 ? "" : "s"} need an image`
                        : "Your source images are ready"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {missingReviewScenes.length > 0
                        ? "Completed images are saved. Generate a paid replacement or choose another image for each missing scene before creating the video."
                        : "Nothing is animating yet. You can keep an image, choose a free source, or generate a paid replacement."}
                    </p>
                    <p className="mt-2 text-xs font-medium text-foreground/80">
                      Regenerating any scene creates a new AI image and costs {GENERATED_IMAGE_CREDITS_PER_VISUAL} credits.
                      That includes a failed scene when its original attempt did not produce a charge. Gallery images and uploads are free.
                    </p>
                  </div>
                  <Button
                    disabled={
                      reviewBusy
                      || selectedReviewScenes.length === 0
                      || replaceableSelectedReviewCount === 0
                    }
                    onClick={requestReplacements}
                    size="sm"
                  >
                    <Sparkles className="mr-2 h-4 w-4" />
                    Regenerate selected images
                    <span className="ml-2 text-xs opacity-80">
                      {selectedReplacementCost === 0
                        ? "Free recovery"
                        : `+${selectedReplacementCost} credits`}
                    </span>
                  </Button>
                </div>
                <div className="mb-4 flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSelectedReviewScenes(
                      reviewScenes
                        .filter((scene) => scene.status !== "pending" && scene.status !== "uncertain")
                        .map((scene) => scene.index),
                    )}
                  >
                    Select all
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setSelectedReviewScenes([])}>
                    Clear selection
                  </Button>
                  <Button
                    className="sm:ml-auto"
                    disabled={
                      reviewBusy
                      || reviewScenes.length !== visualImageCount
                      || missingReviewScenes.length > 0
                      || pendingReviewIndexes.size > 0
                    }
                    onClick={() => void submitReviewRequest("approve", {})}
                    size="sm"
                  >
                    <Check className="mr-2 h-4 w-4" />
                    Approve images and create video
                  </Button>
                </div>
                {reviewMessage && (
                  <p className="mb-3 rounded-md bg-background/70 px-3 py-2 text-xs text-muted-foreground">
                    {reviewMessage}
                  </p>
                )}
                <div className="grid gap-4 md:grid-cols-2">
                  {reviewScenes.map((scene) => {
                    const asset = imagePackAssetByIndex.get(scene.index);
                     const finishedImagePrompt = asset?.prompt?.trim() || scene.prompt;
                    const storyboardShot = Array.isArray(storyboard?.shots)
                      ? storyboard.shots[scene.index] as { label?: string } | undefined
                      : undefined;
                    const selected = selectedReviewScenes.includes(scene.index);
                    const pending = pendingReviewIndexes.has(scene.index);
                    return (
                      <div key={scene.index} className={`rounded-lg border p-3 ${selected ? "border-primary ring-1 ring-primary/40" : "border-border"}`}>
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <label className="flex items-center gap-2 text-sm font-medium">
                            <input
                              type="checkbox"
                              checked={selected}
                              onChange={(event) => setSelectedReviewScenes((current) =>
                                event.target.checked
                                  ? [...current, scene.index]
                                  : current.filter((index) => index !== scene.index))}
                            />
                            Scene {scene.index + 1}{storyboardShot?.label ? ` · ${storyboardShot.label}` : ""}
                          </label>
                          <Badge variant="secondary" className="text-[10px]">
                            {imageSourceLabel[scene.source] ?? scene.source}
                          </Badge>
                        </div>
                        <div className="mb-3 aspect-video overflow-hidden rounded-md bg-muted">
                            {asset && scene.status !== "failed" && scene.status !== "pending" && scene.status !== "uncertain" ? (
                            <img src={`/api/storage${asset.objectPath}`} alt={`Scene ${scene.index + 1}`} className="h-full w-full object-cover" />
                          ) : (
                            <div className="flex h-full flex-col items-center justify-center px-4 text-center text-xs text-muted-foreground">
                              {scene.status === "pending" || scene.status === "uncertain" ? (
                                <Loader2 className="mb-2 h-5 w-5 animate-spin text-primary" />
                              ) : (
                                <TriangleAlert className="mb-2 h-5 w-5 text-amber-500" />
                              )}
                              <span>
                                {scene.errorMessage
                                  ?? (scene.status === "pending"
                                    ? "Image request is still being recovered."
                                    : scene.status === "uncertain"
                                      ? "Image request needs attention before retrying."
                                      : "Image generation failed. Choose a replacement below.")}
                              </span>
                            </div>
                          )}
                        </div>
                        <p className="mb-2 line-clamp-3 text-xs text-muted-foreground">{finishedImagePrompt}</p>
                        <textarea
                          className="mb-2 min-h-20 w-full rounded-md border border-input bg-background px-2 py-1.5 text-xs"
                          value={replacementPrompts[scene.index] ?? finishedImagePrompt}
                          onChange={(event) => setReplacementPrompts((current) => ({
                            ...current,
                            [scene.index]: event.target.value,
                          }))}
                          aria-label={`Replacement prompt for scene ${scene.index + 1}`}
                        />
                        {selected && (
                          <p className="mb-2 rounded bg-muted/50 px-2 py-1.5 text-[11px] text-muted-foreground">
                            Will submit exactly: {replacementPrompts[scene.index] ?? finishedImagePrompt}
                          </p>
                        )}
                        <div className="flex flex-wrap gap-2">
                            <Button
                            variant="ghost"
                            size="sm"
                              disabled={reviewBusy || pending || !asset}
                            onClick={() => setSelectedReviewScenes((current) => current.filter((index) => index !== scene.index))}
                          >
                              <Check className="mr-1.5 h-3.5 w-3.5" /> {asset ? "Keep this image" : "No image to keep"}
                          </Button>
                          <select
                            className="h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-xs"
                            disabled={reviewBusy || pending}
                            value=""
                            onChange={(event) => {
                              if (event.target.value) chooseReviewSource(scene.index, "gallery", event.target.value);
                            }}
                          >
                            <option value="">Use another generated image (free)</option>
                            {reviewGallery.map((galleryAsset) => (
                              <option key={galleryAsset.id} value={galleryAsset.id}>
                                {galleryAsset.prompt.slice(0, 55)} · {job.aspectRatio === "16:9" ? "16:9" : "9:16"}
                              </option>
                            ))}
                          </select>
                          <label className="inline-flex h-8 cursor-pointer items-center rounded-md border border-input px-2 text-xs hover:bg-accent">
                            <ImageIcon className="mr-1.5 h-3.5 w-3.5" /> Upload (free)
                            <input
                              type="file"
                              className="hidden"
                              accept="image/jpeg,image/png,image/webp"
                              disabled={reviewBusy || pending}
                              onChange={(event) => void uploadReviewImage(scene.index, event.target.files?.[0])}
                            />
                          </label>
                        </div>
                        {pending ? (
                          <p className="mt-2 text-xs text-primary">Generating replacement…</p>
                        ) : scene.status === "failed" ? (
                          <p className="mt-2 text-xs font-medium text-primary">
                            New image charge — {GENERATED_IMAGE_CREDITS_PER_VISUAL} credits because the failed attempt was not charged.
                          </p>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
              <div className={`grid grid-cols-2 gap-3 ${
                imagePackAspectRatio === "16:9" ? "sm:grid-cols-2 lg:grid-cols-3" : "sm:grid-cols-3 lg:grid-cols-5"
              }`}>
                {Array.from({ length: visualImageCount }).map((_, index) => {
                  const asset = imagePackAssetByIndex.get(index);
                  return (
                    <div
                      key={asset?.id ?? `pending-image-${index}`}
                      className="overflow-hidden rounded-xl border border-border bg-secondary/25"
                    >
                      <div className={`relative overflow-hidden bg-muted ${
                        imagePackAspectRatio === "16:9" ? "aspect-video" : "aspect-[9/16]"
                      }`}>
                        {asset ? (
                          <motion.img
                            initial={{ opacity: 0, scale: 1.04 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{ duration: 0.35 }}
                            src={`/api/storage${asset.objectPath}`}
                            alt={`Generated image ${index + 1} of ${visualImageCount}`}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-3 text-center">
                            {isActive ? (
                              <>
                                <Loader2 className="h-5 w-5 animate-spin text-primary/70" />
                                <span className="text-xs text-muted-foreground">Creating image {index + 1}</span>
                              </>
                            ) : (
                              <>
                                <X className="h-5 w-5 text-muted-foreground/45" />
                                <span className="text-xs text-muted-foreground">Not created</span>
                              </>
                            )}
                          </div>
                        )}
                        <span className="absolute left-2 top-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          {index + 1}
                        </span>
                      </div>
                      <div className="min-h-12 p-2">
                        <p className="line-clamp-2 text-xs text-muted-foreground">
                          {asset ? asset.prompt : isActive ? "Waiting for this image" : "No image was saved"}
                        </p>
                        {asset && isImagePackJob && (
                          <PhotoNextActions
                            className="mt-2"
                            onAnimate={() => setAnimationAsset(asset)}
                            onTellStory={() => setLocation(storyHandoffUrl(asset.objectPath))}
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        )}

        {/* ── Failed (not auto-retrying) ── */}
        <AnimatePresence>
          {isFailed && !autoRetrying && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              <Card className="border-destructive/40 bg-destructive/5">
                <CardContent className="pt-6 space-y-4">
                  <div className="flex items-start gap-4">
                    <div className="h-10 w-10 rounded-full bg-destructive/15 flex items-center justify-center shrink-0">
                      <AlertCircle className="h-5 w-5 text-destructive" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="font-semibold text-destructive mb-1">{errInfo.headline}</h3>
                      <p className="text-sm text-muted-foreground mb-3">{errInfo.detail}</p>

                      <div className="flex flex-wrap gap-3">
                        {canRetryWithRetainedImages && (
                          <Button
                            onClick={() => void retryWithRetainedImages()}
                            disabled={retryingWithRetainedImages}
                          >
                            {retryingWithRetainedImages ? (
                              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            ) : (
                              <RotateCcw className="mr-2 h-4 w-4" />
                            )}
                            {hasUnreadableSourceFailure
                              ? "Inspect and replace image"
                              : "Resume with saved images"}
                          </Button>
                        )}
                        <Button variant="outline" onClick={() => setLocation("/generate")}>
                          <Plus className="mr-2 h-4 w-4" /> New generation
                        </Button>
                        <Button variant="ghost" onClick={() => setLocation("/dashboard")}>
                          Dashboard
                        </Button>
                      </div>
                      {retainedImageRetryError && (
                        <p className="mt-3 text-sm text-destructive" role="alert">
                          {retainedImageRetryError}
                        </p>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>

        {isComplete && isImagePackJob && (
          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
          >
            <Card className="border-primary/30 bg-primary/[0.04]">
              <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2 font-semibold">
                    <Sparkles className="h-5 w-5 text-primary" />
                    {visualImageCount} {imagePackAspectRatio} {visualImageCount === 1 ? "image is" : "images are"} ready
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Your saved AI stills are ready to add as photo segments in Creator Studio.
                  </p>
                </div>
                <Button onClick={() => setLocation("/editor")} className="shrink-0">
                  <Scissors className="mr-2 h-4 w-4" /> Open Creator Studio
                </Button>
              </CardContent>
            </Card>
          </motion.div>
        )}

        {animationAsset && user?.id && (
          <PhotoAnimationDialog
            open
            onOpenChange={(open) => {
              if (!open) setAnimationAsset(null);
            }}
            source={{ kind: "asset", imageAssetId: animationAsset.id }}
            imageUrl={`/api/storage${animationAsset.objectPath}`}
            userId={user.id}
            initialAspectRatio={imagePackAspectRatio === "16:9" ? "16:9" : "9:16"}
          />
        )}

        {/* ── Complete: video player ── */}
        <AnimatePresence>
          {isComplete && job.videoId && (
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              className="mx-auto w-full max-w-3xl overflow-hidden rounded-2xl border border-primary/30 bg-black shadow-2xl shadow-primary/10"
            >
              <VideoPlayer jobId={job.id} videoId={job.videoId} />
              <DownloadBar jobId={job.id} prompt={job.prompt} card={!!(job.manifest as { holidayCard?: unknown } | null | undefined)?.holidayCard} />

            </motion.div>
          )}
        </AnimatePresence>

        {isComplete && job.videoId && isGenerateJob && <FirstResultNextSteps />}

        {isComplete && job.videoId && (
          <div className="flex flex-col items-center gap-2">
            {job.hasAudio === false && (
              <p className="text-sm text-muted-foreground text-center max-w-sm">
                This video was rendered without a soundtrack — add one in the Editor whenever you're ready.
              </p>
            )}
            <Button
              variant={job.hasAudio === false ? "default" : "outline"}
              className="gap-2"
              onClick={async () => {
                const vid = job.videoId!;
                let video = {
                  objectPath: `/objects/videos/${vid}.mp4`,
                  thumbPath: `/objects/thumbnails/${vid}.jpg`,
                  durationSec: 8,
                  name: job.prompt || "Generated video",
                };
                try {
                  const r = await fetch(`/api/videos/${vid}`, { credentials: "include" });
                  if (r.ok) {
                    const data = await r.json();
                    const v = data.video ?? data;
                    if (v?.videoObjectPath) {
                      video = {
                        objectPath: v.videoObjectPath,
                        thumbPath: v.thumbnailObjectPath ?? video.thumbPath,
                        durationSec: v.durationSeconds || 8,
                        name: v.title || job.prompt || "Generated video",
                      };
                    }
                  }
                } catch {
                  /* fall back to constructed paths */
                }
                sessionStorage.setItem("editor:init", JSON.stringify({ video, videoId: vid }));
                setLocation("/editor");
              }}
            >
              {job.hasAudio === false ? (
                <><Music className="h-4 w-4" /> Add Music</>
              ) : (
                <><Scissors className="h-4 w-4" /> Open in Creator Studio</>
              )}
            </Button>
          </div>
        )}

        {/* ── Remix clips ── */}
        {isComplete && job.videoId && job.aiProvider !== "kling_v4" && (
          <RemixPanel jobId={job.id} requestedDuration={job.requestedDuration} />
        )}
        {isComplete && job.videoId && job.aiProvider === "kling_v4" && (
          <p className="text-sm text-muted-foreground">Clip regeneration is not yet available for Kling 4.0. You can still edit or export this video.</p>
        )}

        {/* ── Social exports (TikTok/Shorts teasers + Spotify Canvas) ── */}
        {isComplete && job.videoId && (
          <SocialExportsPanel videoId={job.videoId} />
        )}

        {/* ── Bundled Lip Sync starts automatically without another charge. ── */}
        {isComplete && job.videoId && bundledLipSyncChildId && (
          <Card className="border-primary/30 bg-primary/5">
            <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-semibold text-foreground">Your AI Lip Sync video is being created</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  It was included in the combined Generate charge. No additional credits will be charged.
                </p>
              </div>
              <Link href={`/jobs/${bundledLipSyncChildId}`}>
                <Button variant="outline">View AI Lip Sync progress</Button>
              </Link>
            </CardContent>
          </Card>
        )}

        {/* ── Standalone Lip Sync for videos that were not purchased as a bundle. ── */}
        {isComplete && job.videoId && !noAudioJob && !bundledLipSyncChildId && (
          <LipSyncPanel
            videoId={job.videoId}
            audioDurationSeconds={typeof analysis?.durationSeconds === "number" ? analysis.durationSeconds : undefined}
            initialStartTime={typeof job.clipStartTime === "number" ? job.clipStartTime : 0}
            initialSeconds={typeof analysis?.lipSyncDurationSeconds === "number" ? analysis.lipSyncDurationSeconds : undefined}
            sourcePriceBasis={
              // Only "ai" and "remix" jobs have well-defined generation
              // inputs (provider/duration/resolution from a real provider
              // call) to price Lip Sync from -- mirrors the exact check the
              // server makes in routes/teasers.ts. Anything else (e.g. a
              // Studio editor_render export) falls back to the
              // duration-based rate inside LipSyncPanel.
              (job as { jobType?: string | null }).jobType === "ai" ||
              (job as { jobType?: string | null }).jobType === "remix"
                ? {
                    requestedDuration: job.requestedDuration ?? null,
                    resolution: (job as { resolution?: string | null }).resolution ?? null,
                    provider: (job as { aiProvider?: string | null }).aiProvider ?? null,
                  }
                : null
            }
          />
        )}

        {/* ── Refer & earn — surfaced right when they've got something to share ── */}
        {isComplete && job.videoId && (
          <ReferEarnCard />
        )}

      </div>
    </div>
  );
}

function StatusBadge({ status, autoRetrying }: { status: string; autoRetrying: boolean }) {
  if (status === "ready") {
    return (
      <span className="inline-flex items-center gap-2 rounded-full border border-green-500/30 bg-green-500/10 px-4 py-1.5 text-sm font-medium text-green-400">
        <CheckCircle2 className="h-4 w-4" /> Ready
      </span>
    );
  }
  if (status === "pending_approval") {
    return (
      <span className="inline-flex items-center gap-2 rounded-full border border-yellow-500/30 bg-yellow-500/10 px-4 py-1.5 text-sm font-medium text-yellow-400">
        <ShieldAlert className="h-4 w-4" /> Images ready · Review required
      </span>
    );
  }
  if (status === "failed" && !autoRetrying) {
    return (
      <span className="inline-flex items-center gap-2 rounded-full border border-destructive/40 bg-destructive/10 px-4 py-1.5 text-sm font-medium text-destructive">
        <AlertCircle className="h-4 w-4" /> Failed
      </span>
    );
  }
  if (autoRetrying) {
    return (
      <span className="inline-flex items-center gap-2 rounded-full border border-yellow-500/30 bg-yellow-500/10 px-4 py-1.5 text-sm font-medium text-yellow-400">
        <RotateCcw className="h-4 w-4 animate-spin" /> Auto-retrying
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-4 py-1.5 text-sm font-medium text-primary capitalize">
      <Loader2 className="h-4 w-4 animate-spin" /> {status}
    </span>
  );
}

function EmailCardForm({ jobId }: { jobId: string }) {
  const [emails, setEmails] = useState<string[]>([""]);
  const [note, setNote] = useState("");
  const [phase, setPhase] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [sentList, setSentList] = useState<string[]>([]);
  const [failedList, setFailedList] = useState<string[]>([]);

  const filled = emails.map((e) => e.trim()).filter(Boolean);
  function setEmail(i: number, v: string) {
    setEmails((prev) => prev.map((e, j) => (j === i ? v : e)));
  }

  async function send() {
    if (phase === "sending" || !filled.length) return;
    setPhase("sending");
    setErrorMsg("");
    try {
      const r = await fetch(`/api/holiday/cards/${jobId}/send-email`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: filled, note: note.trim() }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data?.error || "The email couldn't be sent.");
      setSentList(Array.isArray(data?.sentTo) && data.sentTo.length ? data.sentTo : filled);
      setFailedList(Array.isArray(data?.failed) ? data.failed : []);
      setPhase("sent");
      trackEvent("holiday_card_emailed", { recipients: filled.length });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "The email couldn't be sent.");
      setPhase("error");
    }
  }

  if (phase === "sent") {
    return (
      <div className="w-full rounded-lg border border-border/60 p-3" data-testid="panel-card-email">
        <p className="flex items-center gap-2 text-sm font-medium"><Check className="h-4 w-4 text-primary" /> Sent to {sentList.join(", ")}</p>
        <p className="mt-1 text-xs text-muted-foreground">They'll each get a link to watch your card right away — nothing to download first.</p>
        {failedList.length > 0 && (
          <p className="mt-1 text-xs text-destructive">Couldn't send to {failedList.join(", ")} — check the address and try again.</p>
        )}
        <button type="button" className="mt-2 text-xs font-semibold text-primary underline"
          onClick={() => { setPhase("idle"); setEmails([""]); setNote(""); setSentList([]); setFailedList([]); }} data-testid="button-card-email-again">
          Send to someone else
        </button>
      </div>
    );
  }
  return (
    <div className="w-full rounded-lg border border-border/60 p-3" data-testid="panel-card-email">
      <p className="flex items-center gap-2 text-sm font-semibold"><Mail className="h-4 w-4 text-primary" /> Email this card</p>
      <p className="mt-1 text-xs text-muted-foreground">We'll email each person a link to watch it — no download needed.</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Input type="email" value={emails[0]} onChange={(e) => setEmail(0, e.target.value)} placeholder="their@email.com"
          className="h-9 min-w-[14rem] flex-1" data-testid="input-card-email-to" />
        <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Add a note (optional)"
          className="h-9 min-w-[12rem] flex-1" data-testid="input-card-email-note" />
        <Button size="sm" onClick={() => void send()} disabled={phase === "sending" || !filled.length} data-testid="button-card-email-send">
          {phase === "sending" ? <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> Sending…</> : <><Send className="mr-1.5 h-4 w-4" /> {filled.length > 1 ? `Send to ${filled.length} people` : "Send card"}</>}
        </Button>
      </div>
      {emails.slice(1).map((email, i) => (
        <div key={i + 1} className="mt-2 flex items-center gap-2">
          <Input type="email" value={email} onChange={(e) => setEmail(i + 1, e.target.value)} placeholder="another@email.com"
            className="h-9 min-w-[14rem] flex-1" data-testid={`input-card-email-to-${i + 2}`} />
          <Button type="button" size="icon" variant="ghost" className="h-9 w-9 shrink-0" aria-label="Remove recipient"
            onClick={() => setEmails((prev) => prev.filter((_, j) => j !== i + 1))} data-testid={`button-card-email-remove-${i + 2}`}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      ))}
      {emails.length < 10 && (
        <button type="button" className="mt-2 flex items-center gap-1 text-xs font-semibold text-primary"
          onClick={() => setEmails((prev) => [...prev, ""])} data-testid="button-card-email-add">
          <Plus className="h-3.5 w-3.5" /> Add another recipient
        </button>
      )}
      {phase === "error" && <p className="mt-1 text-xs text-destructive"><AlertCircle className="mr-1 inline h-3 w-3" />{errorMsg}</p>}
    </div>
  );
}

function DownloadBar({ jobId, prompt, card = false }: { jobId: string; prompt?: string | null; card?: boolean }) {
  const { user } = useAuth();
  const needsConfirm = user?.emailConfirmed === false;
  const [status, setStatus] = useState<"idle" | "small" | "full" | "error">("idle");
  // Video cards made in HD come with a 720p copy that is easier to email.
  const [hasSmall, setHasSmall] = useState(false);
  useEffect(() => {
    if (!card) return;
    let live = true;
    fetch(`/api/jobs/${jobId}/video-url`).then((r) => (r.ok ? r.json() : null))
      .then((d: { smallUrl?: string } | null) => { if (live) setHasSmall(!!d?.smallUrl); })
      .catch(() => {});
    return () => { live = false; };
  }, [card, jobId]);

  async function handleDownload(size: "small" | "full") {
    if (status === "small" || status === "full") return;
    setStatus(size);
    try {
      const r = await fetch(`/api/jobs/${jobId}/video-url`);
      if (!r.ok) throw new Error("url");
      const { url, smallUrl } = await r.json() as { url: string; smallUrl?: string };
      // Fetch video blob directly from GCS — CORS is open (access-control-allow-origin: *)
      const vr = await fetch(size === "small" && smallUrl ? smallUrl : url);
      if (!vr.ok) throw new Error("fetch");
      const blob = await vr.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = size === "small" && smallUrl ? `aibeatsync-card-${jobId}-720p.mp4` : card ? `aibeatsync-card-${jobId}${hasSmall ? "-hd" : ""}.mp4` : `beatvision-${jobId}.mp4`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
      trackEvent("export_downloaded", { export_type: "video", ...(card ? { size } : {}) });
      setStatus("idle");
    } catch {
      setStatus("error");
      setTimeout(() => setStatus("idle"), 3000);
    }
  }

  const busy = status === "small" || status === "full";
  const label = (size: "small" | "full", text: string) =>
    status === size ? <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> Downloading…</> : <><Download className="mr-1.5 h-4 w-4" /> {text}</>;

  return (
    <div className="p-4 bg-card flex justify-between items-center border-t border-border gap-3 flex-wrap">
      <div>
        <p className="font-medium text-sm">{card ? "Your video card is ready" : "Your beat-synced video is ready"}</p>
        <p className="text-xs text-muted-foreground mt-0.5">{prompt?.slice(0, 80)}</p>
        {hasSmall && (
          <p className="text-xs text-muted-foreground mt-1 max-w-sm" data-testid="text-card-sizes">
            Two sizes: 720p is best for email and sharing. HD 1080p is sharper but several times bigger, so it may be too large to email. Texting? Share the link instead.
          </p>
        )}
        {status === "error" && <p className="mt-1 text-xs text-destructive"><AlertCircle className="mr-1 inline h-3 w-3" />Download failed. Try again.</p>}
      </div>
      {needsConfirm && (
        <div className="w-full" data-testid="download-confirm-email">
          <ConfirmEmailPanel compact reason={card ? "Confirm your email to download and share your card." : "Confirm your email to download your video."} />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {needsConfirm ? null : hasSmall ? (
          <>
            <Button size="sm" onClick={() => void handleDownload("small")} disabled={busy} data-testid="button-download-720p">
              {label("small", "Download 720p (email)")}
            </Button>
            <Button variant="outline" size="sm" onClick={() => void handleDownload("full")} disabled={busy} data-testid="button-download-hd">
              {label("full", "Download HD 1080p")}
            </Button>
          </>
        ) : (
          <Button variant="outline" size="sm" onClick={() => void handleDownload("full")} disabled={busy}>
            {label("full", "Download")}
          </Button>
        )}
        <Link href="/gallery">
          <Button className="bg-gradient-electric text-white shadow-glow" size="sm">
            View Gallery
          </Button>
        </Link>
      </div>
      {card && !needsConfirm && <EmailCardForm jobId={jobId} />}
    </div>
  );
}

function VideoPlayer({ jobId, videoId }: { jobId: string; videoId: string }) {
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [errored, setErrored] = useState(false);
  const posterSrc = `/api/storage/objects/thumbnails/${videoId}.jpg`;
  const fallbackHref = `/api/jobs/${jobId}/video`;

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/jobs/${jobId}/video-preview-url`)
      .then((r) => {
        if (!r.ok) throw new Error(`${r.status}`);
        return r.json() as Promise<{ url: string }>;
      })
      .then((data) => {
        if (!cancelled) setVideoUrl(data.url);
      })
      .catch(() => {
        if (!cancelled) setErrored(true);
      });
    return () => { cancelled = true; };
  }, [jobId]);

  if (errored) {
    return (
      <div className="aspect-video bg-black flex flex-col items-center justify-center gap-3 text-muted-foreground">
        <AlertCircle className="h-8 w-8" />
        <p className="text-sm">Video could not be loaded.</p>
        <a href={fallbackHref} target="_blank" rel="noopener noreferrer" className="text-xs text-primary hover:underline">
          Try opening directly
        </a>
      </div>
    );
  }

  if (!videoUrl) {
    return (
      <div className="aspect-video bg-black flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="aspect-video relative bg-black">
      <video
        src={videoUrl}
        poster={posterSrc}
        controls
        preload="metadata"
        playsInline
        className="w-full h-full object-contain"
        onError={() => setErrored(true)}
      />
    </div>
  );
}

// ───────────────────────── Remix clips ─────────────────────────

interface RemixClip {
  index: number;
  startTime: number;
  endTime: number;
  durationSec: number;
  prompt: string;
  style: string | null;
}

const REMIX_STYLES = [
  "realistic", "anime", "cinematic", "abstract",
  "neon", "vintage", "fantasy", "documentary",
] as const;

// Mirror of the server's credit math (creditCost.ts): remix cost is per
// regenerated clip (each is its own Runway generation), never the full job.
function estimateRemixCost(
  requestedDuration: string | null | undefined,
  totalClips: number,
  regen: number,
): number {
  const total = Math.max(1, totalClips);
  const r = Math.max(0, Math.min(regen, total));
  if (r === 0) return 0;
  // Each regenerated clip is its own Runway generation: per-clip cost × markup.
  const RUNWAY_USD_PER_SECOND = 0.12, USD_PER_CREDIT = 0.015; // Runway Gen-4.5 direct API rate
  const clipSec = requestedDuration && parseInt(requestedDuration, 10) <= 5 ? 5 : 10;
  const perClip = (clipSec * RUNWAY_USD_PER_SECOND) / USD_PER_CREDIT; // pre-markup
  const markup = total <= 1 ? 2 : 1.5;
  return Math.max(1, Math.ceil(perClip * markup * r));
}

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function RemixPanel({
  jobId,
  requestedDuration,
}: {
  jobId: string;
  requestedDuration: string | null | undefined;
}) {
  const [, setLocation] = useLocation();
  const [clips, setClips] = useState<RemixClip[] | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [style, setStyle] = useState<string>("keep");
  const [promptOverride, setPromptOverride] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  // Karaoke captions burned into the remixed video (moved here from Generate).
  const [videoId, setVideoId] = useState<string | null>(null);
  const [lyricsEnabled, setLyricsEnabled] = useState(false);
  const [lyricsText, setLyricsText] = useState("");
  const [rightsOk, setRightsOk] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncNote, setSyncNote] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/jobs/${jobId}`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled) return;
        const c = (data?.clips as RemixClip[] | undefined) ?? [];
        setClips(Array.isArray(c) ? [...c].sort((a, b) => a.index - b.index) : []);
        if (typeof data?.videoId === "string") setVideoId(data.videoId);
        // Pre-fill with the lyrics the original render used, if any.
        if (typeof data?.lyricsText === "string" && data.lyricsText.trim()) {
          setLyricsText(data.lyricsText);
          setLyricsEnabled(true);
        }
      })
      .catch(() => !cancelled && setClips([]));
    return () => { cancelled = true; };
  }, [jobId]);

  // Auto-sync: AI listens to this video's track and returns word-timed lyrics.
  const autoSync = async () => {
    if (!videoId || !rightsOk) return;
    setSyncing(true);
    setSyncNote(null);
    setError(null);
    try {
      const res = await fetch(`/api/lyrics/align`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          videoId,
          lyricsText: lyricsText.trim() || undefined,
          acceptCopyright: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "Auto-sync failed. Please try again.");
        return;
      }
      if (typeof data?.lrc === "string" && data.lrc.trim()) {
        setLyricsText(data.lrc);
        setSyncNote(
          data.lrc.length > MAX_LYRICS_LENGTH
            ? `Auto-sync produced ${data.lrc.length.toLocaleString()} characters. Shorten the lyrics to ${MAX_LYRICS_LENGTH.toLocaleString()} characters before remixing.`
            : data?.source === "asr"
              ? "Lyrics transcribed from the audio and timed word-by-word — review and edit below."
              : "Your lyrics are now timed word-by-word to the vocals.",
        );
      } else {
        setError("Auto-sync couldn't detect vocals in this track.");
      }
    } catch {
      setError("Network error — please try again.");
    } finally {
      setSyncing(false);
    }
  };

  // Older videos generated before clip metadata existed can't be remixed.
  if (clips !== null && clips.length === 0) return null;

  const toggle = (i: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  };

  // Mirror the server: a remix whose output carries burned lyrics (entered or
  // inherited) is charged the lyric-overlay add-on on top of the clip cost.
  const cost =
    estimateRemixCost(requestedDuration, clips?.length ?? 0, selected.size) +
    (selected.size > 0 && lyricsEnabled && lyricsText.trim() ? LYRIC_OVERLAY_COST : 0);

  const regenerate = async () => {
    if (selected.size === 0) return;
    if (
      lyricsEnabled &&
      lyricsText.trim().length > MAX_LYRICS_LENGTH
    ) {
      setError(
        `Shorten the lyrics to ${MAX_LYRICS_LENGTH.toLocaleString()} characters or fewer before remixing.`,
      );
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/jobs/${jobId}/remix`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clipIndexes: Array.from(selected),
          style: style === "keep" ? undefined : style,
          promptOverride: promptOverride.trim() || undefined,
          // Enabled → burn these lyrics; disabled → clear any inherited ones.
          lyricsText: lyricsEnabled ? lyricsText.trim() : "",
          acceptCopyright: lyricsEnabled && lyricsText.trim() ? rightsOk : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "Could not start the remix. Please try again.");
        setSubmitting(false);
        return;
      }
      // Watch the new remix job progress (the original video stays accessible).
      setLocation(`/jobs/${data.job.id}`);
    } catch {
      setError("Network error — please try again.");
      setSubmitting(false);
    }
  };

  return (
    <Card className="border-primary/20">
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-semibold flex items-center justify-between">
          <span className="flex items-center gap-2">
            <RefreshCw className="h-4 w-4 text-primary" /> Remix clips
          </span>
          {!open && (
            <Button size="sm" variant="outline" onClick={() => setOpen(true)} disabled={clips === null}>
              {clips === null ? <Loader2 className="h-4 w-4 animate-spin" /> : "Remix a clip"}
            </Button>
          )}
        </CardTitle>
      </CardHeader>
      {open && (
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Pick the clips you want to redo. Only those are regenerated — the rest are reused and
            re-stitched with your original audio into a new video. Your current video stays untouched.
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
            {clips?.map((c) => {
              const on = selected.has(c.index);
              return (
                <button
                  key={c.index}
                  type="button"
                  onClick={() => toggle(c.index)}
                  className={`text-left rounded-lg border p-3 transition-colors ${
                    on ? "border-primary bg-primary/10" : "border-border hover:border-primary/40"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="flex items-center gap-1.5 text-sm font-medium">
                      <Clapperboard className="h-3.5 w-3.5 text-primary" /> Clip {c.index + 1}
                    </span>
                    {on && <Check className="h-4 w-4 text-primary" />}
                  </div>
                  <div className="text-xs text-muted-foreground font-mono">
                    {fmtTime(c.startTime)}–{fmtTime(c.endTime)}
                  </div>
                  {c.style && (
                    <div className="text-[11px] text-muted-foreground mt-1 capitalize truncate">
                      {c.style}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-muted-foreground">New style (optional)</label>
              <select
                value={style}
                onChange={(e) => setStyle(e.target.value)}
                className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
              >
                <option value="keep">Keep original style</option>
                {REMIX_STYLES.map((s) => (
                  <option key={s} value={s} className="capitalize">{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground">Prompt override (optional)</label>
              <textarea
                value={promptOverride}
                onChange={(e) => setPromptOverride(e.target.value.slice(0, 1000))}
                placeholder="Describe what these clips should show instead…"
                rows={2}
                className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm resize-none"
              />
            </div>
          </div>

          {/* ── Karaoke captions (burned into the remixed video) ── */}
          <div className="rounded-lg border border-border bg-background/30 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-medium">Lyric video · karaoke captions</p>
                <p className="text-xs text-muted-foreground">
                  Burn lyrics onto the new video — words fill in as they're sung.
                </p>
              </div>
              <Switch checked={lyricsEnabled} onCheckedChange={setLyricsEnabled} />
            </div>

            {lyricsEnabled && (
              <div className="space-y-3">
                <textarea
                  value={lyricsText}
                  onChange={(e) =>
                    setLyricsText(e.target.value.slice(0, MAX_LYRICS_LENGTH))
                  }
                  placeholder="Paste your lyrics here — or leave empty and hit Auto-sync to transcribe them from the track. LRC with [mm:ss] timestamps works too…"
                  rows={5}
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm resize-none"
                  data-testid="textarea-remix-lyrics"
                />
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-muted-foreground">
                    {lyricsText.length.toLocaleString()}/
                    {MAX_LYRICS_LENGTH.toLocaleString()} characters
                    {/\[\d{1,2}:\d{2}/.test(lyricsText)
                      ? " · LRC timestamps detected — exact sync"
                      : lyricsText.trim()
                        ? " · no timestamps — lines will be spread evenly (paste LRC for exact sync)"
                        : ""}
                  </p>
                  {!lyricsText.trim() && (
                    <button
                      type="button"
                      onClick={() => setLyricsText(SAMPLE_LYRICS)}
                      className="text-xs text-primary hover:underline shrink-0"
                      data-testid="button-remix-lyrics-sample"
                    >
                      Try a sample
                    </button>
                  )}
                </div>
                <label className="flex items-start gap-2 text-xs text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rightsOk}
                    onChange={(e) => setRightsOk(e.target.checked)}
                    className="mt-0.5"
                    data-testid="checkbox-remix-rights"
                  />
                  <span>I confirm I have the rights to this song and its lyrics.</span>
                </label>
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <span className="text-xs text-muted-foreground">
                    {syncNote ??
                      (!rightsOk
                        ? "Tick the rights box above to enable Auto-sync (2 credits)."
                        : /\[\d{1,2}:\d{2}/.test(lyricsText)
                          ? "Timestamps detected — already synced."
                          : "Auto-sync listens to the track and times each word (2 credits). Leave the box empty to transcribe the lyrics too.")}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={autoSync}
                    disabled={syncing || !rightsOk || !videoId}
                    className="gap-2"
                    data-testid="button-remix-autosync"
                  >
                    {syncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                    {syncing ? "Listening to the track…" : "Auto-sync to vocals"}
                  </Button>
                  <UiTooltip>
                    <TooltipTrigger asChild>
                      <button type="button" aria-label="Auto-sync cost details" className="text-muted-foreground hover:text-foreground transition-colors shrink-0" data-testid="tooltip-remix-autosync-cost">
                        <Info className="h-4 w-4" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="top" className="max-w-[260px] text-xs">
                      Auto-sync costs {LYRIC_ALIGN_COST} credits each run — AI listens to the track and times every word to the vocals. Remixing with lyrics also adds {LYRIC_OVERLAY_COST} credits to the remix cost for the karaoke burn (included in the total shown).
                    </TooltipContent>
                  </UiTooltip>
                </div>
              </div>
            )}
          </div>

          {error && (
            <div className="flex items-start gap-2 text-sm text-destructive">
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" /> {error}
            </div>
          )}

          <div className="flex items-center justify-between gap-3 flex-wrap">
            <span className="text-sm text-muted-foreground">
              {selected.size === 0
                ? "Select at least one clip"
                : <>Regenerating {selected.size} of {clips?.length} clips · <span className="font-medium text-foreground tabular-nums">~{cost} credits</span></>}
            </span>
            <Button
              onClick={regenerate}
              disabled={submitting || selected.size === 0 || (lyricsEnabled && !!lyricsText.trim() && !rightsOk)}
              className="gap-2"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              Regenerate selected
            </Button>
          </div>
        </CardContent>
      )}
    </Card>
  );
}
