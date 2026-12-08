import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { useToast } from "@/hooks/use-toast";
import {
  buildSrtFromSegments,
  downloadTextFile,
  formatTimestampedTranscript,
  SAVED_TRANSCRIPTS_QUERY_KEY,
  transcriptDownloadBaseName,
  type SavedTranscriptSummary,
  type VideoTranscriptResult,
} from "@/lib/videoTranscript";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertCircle, Download, Eye, FileText, Link2, Loader2, Mic2, Trash2 } from "lucide-react";

type ExportFormat = "txt" | "timestamps" | "srt";

async function loadVideoTranscript(id: string): Promise<VideoTranscriptResult> {
  const response = await fetch(`/api/transcripts/${encodeURIComponent(id)}`, { credentials: "include" });
  if (!response.ok) throw new Error("load_failed");
  return response.json();
}

async function loadPodcastTranscript(id: string): Promise<string> {
  const response = await fetch(`/api/podcast/jobs/${encodeURIComponent(id)}`, { credentials: "include" });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || typeof data.transcript !== "string" || !data.transcript) throw new Error("load_failed");
  return data.transcript;
}

function formatSavedDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function SavedTranscripts({ onOpen }: { onOpen: (transcript: VideoTranscriptResult) => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<SavedTranscriptSummary | null>(null);

  const query = useQuery({
    queryKey: SAVED_TRANSCRIPTS_QUERY_KEY,
    queryFn: async () => {
      const response = await fetch("/api/transcripts", { credentials: "include" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error("list_failed");
      return (data.transcripts ?? []) as SavedTranscriptSummary[];
    },
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const response = await fetch(`/api/transcripts/${encodeURIComponent(id)}`, { method: "DELETE", credentials: "include" });
      if (!response.ok) throw new Error("delete_failed");
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: SAVED_TRANSCRIPTS_QUERY_KEY });
      toast({ title: "Transcript deleted" });
    },
    onError: () => toast({ title: "Could not delete", description: "Please try again.", variant: "destructive" }),
    onSettled: () => setPendingDelete(null),
  });

  const run = async (key: string, task: () => Promise<void>) => {
    setBusy(key);
    try {
      await task();
    } catch {
      toast({ title: "Could not load this transcript", description: "Please try again.", variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  const exportItem = (item: SavedTranscriptSummary, format: ExportFormat) =>
    run(`${item.id}:${format}`, async () => {
      const base = transcriptDownloadBaseName(item.title, item.videoId ?? item.id);
      if (item.kind === "podcast") {
        downloadTextFile(await loadPodcastTranscript(item.id), `${base}.txt`, "text/plain;charset=utf-8");
        return;
      }
      const transcript = await loadVideoTranscript(item.id);
      if (format === "srt") {
        downloadTextFile(buildSrtFromSegments(transcript.segments), `${base}.srt`, "application/x-subrip;charset=utf-8");
      } else if (format === "timestamps") {
        downloadTextFile(formatTimestampedTranscript(transcript.segments), `${base}-timestamps.txt`, "text/plain;charset=utf-8");
      } else {
        downloadTextFile(transcript.text, `${base}.txt`, "text/plain;charset=utf-8");
      }
    });

  const openItem = (item: SavedTranscriptSummary) =>
    run(`${item.id}:open`, async () => onOpen(await loadVideoTranscript(item.id)));

  const items = query.data ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><FileText className="h-5 w-5 text-primary" /> My transcripts</CardTitle>
        <CardDescription>Every transcript you create is saved here. Open it again or export it any time.</CardDescription>
      </CardHeader>
      <CardContent>
        {query.isLoading ? (
          <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>
        ) : query.isError ? (
          <p role="alert" className="flex gap-2 text-sm text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            We couldn't load your saved transcripts.
            <button type="button" className="underline" onClick={() => void query.refetch()}>Try again</button>
          </p>
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">No transcripts yet. Transcribe a video link or upload an episode and it will appear here.</p>
        ) : (
          <ul className="divide-y divide-border/60">
            {items.map((item) => (
              <li key={`${item.kind}-${item.id}`} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium" title={item.title}>{item.title}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <Badge variant="outline" className="gap-1">
                      {item.kind === "podcast" ? <Mic2 className="h-3 w-3" /> : <Link2 className="h-3 w-3" />}
                      {item.kind === "podcast" ? "Episode" : "Video link"}
                    </Badge>
                    {item.language && <span>{item.language}</span>}
                    <span>{formatSavedDate(item.savedAt)}</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {item.kind === "podcast" ? (
                    <Button asChild variant="secondary" size="sm">
                      <Link href={`/podcast/${encodeURIComponent(item.id)}`}><Eye className="mr-1.5 h-4 w-4" />Open</Link>
                    </Button>
                  ) : (
                    <Button variant="secondary" size="sm" disabled={busy !== null} onClick={() => void openItem(item)}>
                      {busy === `${item.id}:open` ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Eye className="mr-1.5 h-4 w-4" />}Open
                    </Button>
                  )}
                  <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => void exportItem(item, "txt")}>
                    {busy === `${item.id}:txt` ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Download className="mr-1.5 h-4 w-4" />}.txt
                  </Button>
                  {item.kind === "video_link" && (
                    <>
                      <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => void exportItem(item, "timestamps")}>
                        <Download className="mr-1.5 h-4 w-4" />Timestamped
                      </Button>
                      <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => void exportItem(item, "srt")}>
                        <Download className="mr-1.5 h-4 w-4" />.srt
                      </Button>
                      <Button variant="ghost" size="sm" aria-label={`Delete ${item.title}`} disabled={busy !== null} onClick={() => setPendingDelete(item)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <AlertDialog open={pendingDelete !== null} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this transcript?</AlertDialogTitle>
            <AlertDialogDescription>
              "{pendingDelete?.title}" will be removed from your saved transcripts. You can fetch it again from the video link later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => pendingDelete && remove.mutate(pendingDelete.id)}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
