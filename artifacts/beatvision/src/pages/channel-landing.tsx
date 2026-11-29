import { Link } from "wouter";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { track } from "@/lib/analytics";
import { useAuth } from "@/hooks/useAuth";
import { buildAuthUrl } from "@/lib/authIntent";
import { useSEO } from "@/hooks/useSEO";
import { FREE_OFFER_COPY } from "@/lib/freeOffer";

// Landing pages for viewers arriving from the owner's YouTube channels. No main
// menu (see App.tsx CHANNEL_LANDING_PATHS): one example, three steps, one action.
// UTM parameters on the inbound link are captured by lib/analytics.
export const CHANNEL_LANDINGS = {
  nbnf: {
    path: "/nbnf",
    channel: "No Boss No Filter",
    title: "Turn your podcast into clips like these",
    sub: "Upload an episode and get captioned highlight videos for TikTok, Reels and Shorts, with you on screen if you like.",
    video: "/sample2.mp4",
    to: "/podcast",
    steps: [
      "Upload your episode or recording",
      "AI finds the best moments and adds captions",
      "Export vertical clips, ready to post",
    ],
    seoTitle: "Podcast to Short Clips | AIBeatSync",
  },
  sot: {
    path: "/sot",
    channel: "Strange or True",
    title: "Turn any script into a narrated story video",
    sub: "Paste your story. AIBeatSync adds narration, AI scenes and captions, ready for a story channel.",
    video: "/homepage-demo.mp4",
    to: "/generate?guide=narration",
    steps: [
      "Paste your script or story",
      "Pick a narrator voice and a visual style",
      "Review the scenes, then export your video",
    ],
    seoTitle: "Script to Story Video | AIBeatSync",
  },
} as const;

export type ChannelLandingId = keyof typeof CHANNEL_LANDINGS;

export default function ChannelLanding({ id }: { id: ChannelLandingId }) {
  const page = CHANNEL_LANDINGS[id];
  useSEO({ title: page.seoTitle, description: page.sub, canonical: page.path });
  const { isAuthenticated } = useAuth();
  const href = isAuthenticated ? page.to : buildAuthUrl("/register", { returnTo: page.to });

  return (
    <div className="flex min-h-screen flex-col bg-black text-white">
      <div className="container mx-auto flex max-w-5xl flex-1 flex-col px-4 py-8 md:py-14">
        <Link href="/" className="mb-8 text-lg font-bold tracking-tight text-white/90" data-testid="link-landing-home">AIBeatSync</Link>
        <div className="flex flex-col items-center gap-10 md:flex-row md:items-start">
          <div className="flex-1 text-center md:text-left">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-primary">As seen on {page.channel}</p>
            <h1 className="mb-4 text-4xl font-extrabold leading-tight tracking-tight md:text-5xl" data-testid="text-landing-title">{page.title}</h1>
            <p className="mb-6 text-lg text-white/65">{page.sub}</p>
            <ol className="mb-7 space-y-3 text-left">
              {page.steps.map((step, i) => (
                <li key={step} className="flex items-center gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-electric text-sm font-bold">{i + 1}</span>
                  <span className="text-white/85">{step}</span>
                </li>
              ))}
            </ol>
            <Link href={href} onClick={() => track("cta_click", { location: `landing_${id}`, action: "start_free", label: "Make your first video free" })} data-testid="link-landing-cta">
              <Button size="lg" className="w-full rounded-full bg-gradient-electric px-8 text-base text-white shadow-glow hover:opacity-90 sm:w-auto">
                Make your first video free <ArrowRight className="ml-2 h-5 w-5" />
              </Button>
            </Link>
            <p className="mt-3 text-xs text-white/55">No credit card required. {FREE_OFFER_COPY.short} Plans from $20/month.</p>
            <ul className="mt-6 space-y-1.5 text-sm text-white/60">
              <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-primary" />Vertical and widescreen exports up to 1080p</li>
              <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-primary" />Captions, music and presenter layouts built in</li>
              <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-primary" />Cancel or change plans anytime</li>
            </ul>
          </div>
          <div className="w-full max-w-[300px] shrink-0">
            <div className="aspect-[9/16] overflow-hidden rounded-3xl border border-white/10 bg-white/5 shadow-2xl shadow-primary/20">
              <video src={page.video} autoPlay muted loop playsInline preload="metadata" className="h-full w-full object-cover" data-testid="video-landing-example" />
            </div>
          </div>
        </div>
      </div>
      <footer className="border-t border-white/10 py-5 text-center text-xs text-white/40">
        © {new Date().getFullYear()} AIBeatSync · <Link href="/terms" className="hover:text-white">Terms</Link> · <Link href="/privacy" className="hover:text-white">Privacy</Link>
      </footer>
    </div>
  );
}
