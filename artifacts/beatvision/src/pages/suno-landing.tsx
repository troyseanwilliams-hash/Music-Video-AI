import { useEffect } from "react";
import { useLocation, Link } from "wouter";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Download, Wand2, Clapperboard, Mic2, ArrowRight, Sparkles } from "lucide-react";
import { motion } from "framer-motion";
import { AuroraBackground } from "@/components/AuroraBackground";
import { buildAuthUrl } from "@/lib/authIntent";

/**
 * SEO landing page: "Turn your Suno song into a music video."
 * Suno encrypts its song links, so Suno tracks come in as downloaded files
 * (MP3, M4A or WAV) uploaded on the Generate page.
 */
export default function SunoLanding() {
  const { isAuthenticated } = useAuth();
  const [, setLocation] = useLocation();

  useEffect(() => {
    document.title = "Suno to Music Video — AIBeatSync";
    const meta = document.querySelector('meta[name="description"]');
    const prev = meta?.getAttribute("content") ?? null;
    meta?.setAttribute(
      "content",
      "Download your Suno song, upload it, and create a beat-synced AI music video with a script written for the whole song. Review costs before you start.",
    );
    return () => {
      document.title = "AIBeatSync";
      if (prev && meta) meta.setAttribute("content", prev);
    };
  }, []);

  function handleGo() {
    setLocation(isAuthenticated ? "/generate" : buildAuthUrl("/register", { returnTo: "/generate" }));
  }

  const steps = [
    {
      icon: Download,
      title: "Download your Suno song",
      body: "Open the song on suno.com and choose ⋯ → Download → MP3 Audio (or WAV). MP3, M4A and WAV all work.",
    },
    {
      icon: Wand2,
      title: "Upload it and write your script",
      body: "Upload the file, type a theme, and Write my script plans a scene for every 10 seconds of the song, paced to its verses, chorus and lyrics.",
    },
    {
      icon: Clapperboard,
      title: "Get your video",
      body: "A beat-synced AI music video, ready for YouTube, TikTok or Spotify Canvas, with optional karaoke-style lyrics.",
    },
  ];

  return (
    <div className="relative overflow-hidden">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[700px] h-[700px] bg-primary/8 rounded-full blur-[160px] pointer-events-none" />
      <AuroraBackground className="opacity-60" />

      <section className="container mx-auto px-6 pt-20 pb-16 max-w-3xl text-center relative z-10">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
          <div className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-medium text-primary mb-6">
            <Sparkles className="h-3.5 w-3.5" />
            Made a song on Suno? Give it a video.
          </div>
          <h1 className="text-4xl md:text-5xl font-bold tracking-tight mb-4">
            Turn your <span className="bg-gradient-electric bg-clip-text text-transparent">Suno song</span> into a music video
          </h1>
          <p className="text-muted-foreground text-lg mb-8">
            Upload the song you downloaded from Suno, describe your story, and get an AI-generated video cut to your beat,
            with an optional, separately priced karaoke lyric overlay.
          </p>
          <Button size="lg" onClick={handleGo} className="h-12 px-6 bg-gradient-electric text-white shadow-glow" data-testid="button-suno-landing-go">
            Upload my Suno song
            <ArrowRight className="ml-2 h-4 w-4" />
          </Button>
          <p className="text-xs text-muted-foreground mt-4">
            AI video generation uses credits. Review the cost before confirming. Writing the script is free.
          </p>
        </motion.div>
      </section>

      <section className="container mx-auto px-6 pb-16 max-w-4xl relative z-10">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {steps.map((s, i) => (
            <div key={s.title} className="rounded-xl border border-border bg-card/40 p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-electric shadow-glow mb-4">
                <s.icon className="h-5 w-5 text-white" />
              </div>
              <div className="text-xs font-medium text-muted-foreground mb-1">Step {i + 1}</div>
              <h3 className="font-semibold mb-2">{s.title}</h3>
              <p className="text-sm text-muted-foreground">{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="container mx-auto px-6 pb-20 max-w-3xl relative z-10">
        <div className="rounded-xl border border-primary/25 bg-primary/5 p-6 flex items-start gap-4">
          <Mic2 className="h-6 w-6 text-primary shrink-0 mt-0.5" />
          <div>
            <h3 className="font-semibold mb-1">Karaoke lyric sync, built in</h3>
            <p className="text-sm text-muted-foreground">
              Paste your Suno lyrics, or let us hear them from the song, and every word fills in on-screen as it's sung.
              Got an .lrc file with timestamps? We'll sync to it exactly.
            </p>
          </div>
        </div>
        <div className="text-center mt-10">
          <Link href="/explore">
            <Button variant="outline">See videos others have made</Button>
          </Link>
        </div>
      </section>
    </div>
  );
}
