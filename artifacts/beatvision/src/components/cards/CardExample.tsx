import { useState } from "react";
import { Play } from "lucide-react";
import { trackEvent } from "@/lib/analytics";

/**
 * An 18-second video card made in AIBeatSync (public "Example: holiday video card",
 * video 05d9b91d). Served as a 720p static copy (1.7 MB, fast start) so it plays
 * straight away instead of streaming the 12 MB original through the app server.
 */
export const CARD_EXAMPLE = {
  src: "/card-example.mp4",
  poster: "/card-example.jpg",
};

/** Vertical example video; loads only when someone presses play. */
export function CardExampleVideo({ where, className = "" }: { where: string; className?: string }) {
  const [playing, setPlaying] = useState(false);
  return (
    <div className={`relative aspect-[9/16] w-full overflow-hidden rounded-xl border border-border/60 bg-black ${className}`} data-testid={`card-example-${where}`}>
      {playing ? (
        <video src={CARD_EXAMPLE.src} poster={CARD_EXAMPLE.poster} controls autoPlay playsInline className="h-full w-full object-contain" />
      ) : (
        <button type="button" onClick={() => { setPlaying(true); trackEvent("card_example_played", { where }); }}
          className="group absolute inset-0 h-full w-full" aria-label="Play an example video card">
          <img src={CARD_EXAMPLE.poster} alt="Example video card: a family's Christmas photos with a narrated message" className="h-full w-full object-cover" loading="lazy" />
          <span className="absolute inset-0 flex items-center justify-center bg-black/25 transition-colors group-hover:bg-black/10">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/90 text-black shadow-lg"><Play className="ml-1 h-6 w-6" /></span>
          </span>
          <span className="absolute bottom-2 left-2 rounded bg-black/60 px-2 py-0.5 text-[11px] text-white">Example · 18s · sound on</span>
        </button>
      )}
    </div>
  );
}

const STEPS = [
  ["Pick a theme", "Christmas, Hanukkah, New Year, birthdays, Valentine's Day and more. Each comes with its own music."],
  ["Add your photos", "Upload them, pick from My Gallery, or create new ones with AI. Up to 12."],
  ["Write your message", "Or start from a ready-made funny or sentimental line, then make it yours."],
  ["Choose a voice and create", "A warm voice reads your message over the photos. Download the video or share the link."],
] as const;

/** "How it works" help for video cards, with the example video. */
export function CardHowItWorks({ where }: { where: string }) {
  return (
    <section className="grid items-start gap-4 rounded-2xl border border-primary/25 bg-gradient-to-br from-[#5b2a86]/20 via-transparent to-[#7a1020]/20 p-4 sm:grid-cols-[1fr_160px]" data-testid="card-how-it-works">
      <div>
        <h2 className="text-sm font-semibold">How it works</h2>
        <ol className="mt-2 space-y-2">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="flex gap-3 text-sm">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/20 text-xs font-bold text-primary">{i + 1}</span>
              <span><strong>{title}.</strong> <span className="text-muted-foreground">{text}</span></span>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-xs text-muted-foreground">It takes about a minute to render. Your finished card is saved in My Gallery.</p>
      </div>
      <div className="mx-auto w-[160px]">
        <CardExampleVideo where={where} />
        <p className="mt-1 text-center text-[11px] text-muted-foreground">Made with AIBeatSync</p>
      </div>
    </section>
  );
}
