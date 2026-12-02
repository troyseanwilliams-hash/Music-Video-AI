import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { track } from "@/lib/analytics";
import { useAuth } from "@/hooks/useAuth";
import { buildAuthUrl } from "@/lib/authIntent";
import {
  ArrowRight,
  Music,
  Mic2,
  ScrollText,
  Video,
  Upload,
  Palette,
  Download,
  Sparkles,
  CheckCircle2,
  BadgeCheck,
  Gift,
} from "lucide-react";
import { AuroraBackground } from "@/components/AuroraBackground";
import { useSEO } from "@/hooks/useSEO";
import { FREE_OFFER_COPY, freeOfferTerms } from "@/lib/freeOffer";
import { cardSeasonLive } from "@/lib/cardSeason";
import { CardExampleVideo } from "@/components/cards/CardExample";

// One path per kind of audio. Each card goes straight into the right tool.
const AUDIO_PATHS = [
  {
    id: "song",
    title: "I have a song",
    desc: "Beat-synced music videos, lyric and karaoke videos, Spotify Canvas loops.",
    cta: "Make a music video",
    to: "/generate",
    action: "path_song",
    icon: Music,
  },
  {
    id: "podcast",
    title: "I have a podcast episode",
    desc: "Upload an episode and get captioned highlight videos for TikTok, Reels and Shorts.",
    cta: "Make episode highlights",
    to: "/podcast",
    action: "path_podcast",
    icon: Mic2,
  },
  {
    id: "story",
    title: "I have a script or story",
    desc: "Paste a script. Get narration, AI scenes and captions, ready for a story channel.",
    cta: "Make a story video",
    to: "/generate",
    action: "path_story",
    icon: ScrollText,
  },
  {
    id: "footage",
    title: "I have my own footage",
    desc: "Edit on a timeline with presenter layouts, overlays, captions and music.",
    cta: "Open Creator Studio",
    to: "/editor",
    action: "path_footage",
    icon: Video,
  },
] as const;

const STEPS = [
  { title: "Add your audio", desc: "A song, an episode, a voice note or a script.", icon: Upload },
  { title: "Pick a style", desc: "AI builds the scenes, captions and timing. Change anything you like.", icon: Palette },
  { title: "Export and post", desc: "Vertical or widescreen, up to 1080p, ready for TikTok, Reels, Shorts and YouTube.", icon: Download },
] as const;

// New Creator Studio tools (November 2026). Keep plan notes in sync with the pricing page.
const STUDIO_NEW = [
  {
    title: "AI narration in 38 voices",
    desc: "Type a script and pick a voice, or record or upload your own voiceover. The music lowers while it speaks.",
    icon: Mic2,
  },
  {
    title: "Subtitles timed to the voice",
    desc: "Each line appears as the narrator says it, in Creator Studio and in story videos. Starter, Pro and Studio plans.",
    icon: ScrollText,
  },
  {
    title: "Title and info cards",
    desc: "Title, data, big-number, name-bar and credit cards in your colours, placed right on the timeline.",
    icon: Palette,
  },
  {
    title: "Your watermark and brand kit",
    desc: "Stamp your channel name or logo on every video and save your colours and voice. Any plan or credit pack.",
    icon: BadgeCheck,
  },
] as const;

const GALLERY = ["/sample1.mp4", "/sample2.mp4", "/sample3.mp4"] as const;

const FAQ = [
  {
    q: "How much does it cost?",
    a: "Creating an account is free and comes with 150 welcome credits. Plans start at $20/month, and one-time credit packs start at $5. Cancel or change plans anytime.",
  },
  {
    q: "What audio can I use?",
    a: "MP3, M4A, WAV, FLAC, AAC or MP4 files up to 50 MB (including songs you download from Suno), a script you paste in, or music you generate here. Use audio you own or have the rights to.",
  },
  {
    q: "Do I need editing skills?",
    a: "No. AI handles the scenes, captions and timing. Creator Studio is there when you want to fine-tune clips, overlays or presenter layouts yourself.",
  },
  {
    q: "Can I put myself on screen?",
    a: "Yes. Add your recording in Creator Studio and pick a presenter layout: a corner circle, a corner window, split screen, or stacked for Shorts.",
  },
  {
    q: "Can I add narration and subtitles?",
    a: "Yes. Write a script and pick one of 38 AI voices, or record your own voiceover. On Starter, Pro and Studio plans, subtitles are timed to the voice automatically.",
  },
  {
    q: "Which formats can I export?",
    a: "Vertical 9:16 for TikTok, Reels and Shorts, or widescreen 16:9 for YouTube, at 720p or 1080p.",
  },
] as const;

export default function Home() {
  useSEO({
    title: "Holiday Video Cards & Audio-to-Video Maker",
    description: "Make a holiday video card in a minute: your photos, holiday music and a warm voice reading your message. Your first card is free. Or turn any song, podcast or script into short videos.",
    canonical: "/",
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      "name": "AIBeatSync",
      "applicationCategory": "MultimediaApplication",
      "offers": {
        "@type": "Offer",
        "price": "0",
        "priceCurrency": "USD",
        "description": freeOfferTerms,
      },
    },
  });

  const { isAuthenticated } = useAuth();
  const trackCTA = (location: string, action: string, label: string) => {
    track("cta_click", { location, action, label });
  };
  const startHref = isAuthenticated ? "/generate" : buildAuthUrl("/register", { returnTo: "/generate" });
  const studioHref = isAuthenticated ? "/editor" : buildAuthUrl("/register", { returnTo: "/editor" });
  // Through Valentine's Day the page leads with video cards, which visitors can
  // make without an account. The any-audio hero follows right below.
  const cardSeason = cardSeasonLive();
  const AudioHeading = cardSeason ? "h2" : "h1";

  return (
    <div className="flex flex-col min-h-[calc(100vh-4rem)] bg-black text-white selection:bg-primary/30">
      <main className="flex-1">
        {/* Seasonal hero: video cards, no account needed to start. */}
        {cardSeason && (
          <section className="relative overflow-hidden border-b border-white/5 bg-gradient-to-br from-[#7a1020] via-[#3a0a12] to-black" data-testid="section-card-hero">
            <div className="container mx-auto max-w-6xl px-4 pt-10 pb-12 md:pt-16 md:pb-16">
              <div className="flex flex-col items-center gap-8 lg:flex-row lg:gap-12">
                <div className="flex flex-1 flex-col items-center text-center lg:items-start lg:text-left">
                  <div className="mb-5 inline-flex items-center rounded-full border border-[#e8c46a]/30 bg-black/30 px-4 py-1.5 text-xs font-medium text-[#f0d080] sm:text-sm">
                    <Gift className="mr-2 h-4 w-4" />
                    Christmas · Hanukkah · New Year · birthdays · Valentine's Day
                  </div>
                  <h1 className="mb-5 text-4xl font-extrabold leading-[1.05] tracking-tighter sm:text-5xl md:text-6xl" data-testid="text-card-hero-title">
                    Make a holiday video card{" "}
                    <span className="text-[#e8c46a]">in a minute.</span>
                  </h1>
                  <p className="mb-7 max-w-xl text-base leading-relaxed text-white/75 sm:text-lg">
                    Your photos, holiday music and a warm voice reading your message. Send it by email or text, or post it anywhere.
                  </p>
                  <div className="flex w-full flex-col items-center gap-3 sm:w-auto sm:flex-row lg:items-start">
                    <Link href="/holiday-card" onClick={() => trackCTA("card_hero", "open_holiday", "Make a card free")} data-testid="link-card-hero">
                      <Button size="lg" className="w-full rounded-full bg-[#e8c46a] px-8 text-base font-semibold text-black hover:bg-[#f0d080] sm:w-auto">
                        Make a card free <ArrowRight className="ml-2 h-5 w-5" />
                      </Button>
                    </Link>
                    <a href="#make-videos" onClick={() => trackCTA("card_hero", "see_videos", "Or make short videos")} className="text-sm text-white/70 underline-offset-4 hover:text-white hover:underline" data-testid="link-card-hero-videos">
                      Or turn any audio into short videos
                    </a>
                  </div>
                  <p className="mt-3 text-xs text-white/60" data-testid="text-card-hero-free">
                    Your first card is free. Start right away, no account needed until you create it.
                  </p>
                </div>
                <div className="w-full max-w-[240px] shrink-0 sm:max-w-[280px]">
                  <CardExampleVideo where="home_hero" className="rounded-3xl border-white/10 shadow-2xl shadow-black/50" />
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Hero: the promise, one example, one primary action. */}
        <section id="make-videos" className="relative scroll-mt-16 overflow-hidden border-b border-white/5">
          <div className="absolute inset-0 z-0">
            <AuroraBackground />
          </div>
          <div className="absolute inset-0 bg-gradient-to-b from-transparent via-black/40 to-black pointer-events-none z-0" />
          <div className="container relative z-10 mx-auto max-w-6xl px-4 pt-10 pb-12 md:pt-20 md:pb-20">
            <div className="flex flex-col items-center gap-8 lg:flex-row lg:gap-12">
              <div className="flex flex-1 flex-col items-center text-center lg:items-start lg:text-left">
                <div className="mb-5 inline-flex items-center rounded-full border border-white/10 bg-white/5 px-4 py-1.5 text-xs font-medium text-white/80 backdrop-blur-md sm:text-sm">
                  <Sparkles className="mr-2 h-4 w-4 text-primary" />
                  Songs · podcasts · stories · your own footage
                </div>
                <AudioHeading className="mb-5 text-4xl font-extrabold leading-[1.05] tracking-tighter sm:text-5xl md:text-6xl" data-testid="text-hero-title">
                  Turn any audio into{" "}
                  <span className="bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">short videos.</span>
                </AudioHeading>
                <p className="mb-7 max-w-xl text-base font-light leading-relaxed text-white/65 sm:text-lg">
                  Drop in a song, a podcast episode, a voice note or a script. Get captioned, beat-synced videos for TikTok, Reels, Shorts and YouTube in minutes.
                </p>
                <div className="flex w-full flex-col items-center gap-3 sm:w-auto sm:flex-row lg:items-start">
                  <Link href={startHref} onClick={() => trackCTA("hero", "start_free", "Make your first video free")} data-testid="link-hero-register">
                    <Button size="lg" className="w-full rounded-full bg-gradient-electric px-7 text-base text-white shadow-glow hover:opacity-90 sm:w-auto">
                      Make your first video free <ArrowRight className="ml-2 h-5 w-5" />
                    </Button>
                  </Link>
                  <Link href={studioHref} onClick={() => trackCTA("hero", "open_editor", "Open Creator Studio")} data-testid="link-hero-montage">
                    <Button size="lg" variant="outline" className="w-full rounded-full border-white/20 bg-white/5 px-7 text-base text-white hover:bg-white/10 sm:w-auto">
                      Open Creator Studio
                    </Button>
                  </Link>
                </div>
                {!isAuthenticated && (
                  <p className="mt-3 text-xs text-white/55" data-testid="text-hero-no-card">
                    No credit card required. {FREE_OFFER_COPY.short}
                  </p>
                )}
              </div>
              <div className="w-full max-w-[300px] shrink-0 sm:max-w-[340px]">
                <div className="relative aspect-[9/16] overflow-hidden rounded-3xl border border-white/10 bg-white/5 shadow-2xl shadow-primary/20">
                  <video
                    src="/homepage-demo.mp4"
                    poster="/kling-showcase-poster.jpg"
                    autoPlay
                    muted
                    loop
                    playsInline
                    preload="metadata"
                    className="h-full w-full object-cover"
                    data-testid="video-hero-demo"
                    onPlay={() => track("demo_video_play", { location: "hero", src: "homepage-demo" })}
                  />
                  <span className="absolute bottom-3 left-3 rounded-full bg-black/60 px-3 py-1 text-[11px] text-white/80 backdrop-blur">
                    Made with AIBeatSync
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Seasonal: holiday video cards (the card hero above covers it during card season) */}
        {!cardSeason && <section className="border-b border-white/5 bg-gradient-to-r from-[#7a1020] via-[#3a0a12] to-black py-6" data-testid="section-holiday-banner">
          <div className="container mx-auto flex max-w-5xl flex-col items-center gap-3 px-4 text-center md:flex-row md:justify-between md:text-left">
            <p className="flex items-center gap-2 text-white"><Gift className="h-5 w-5 shrink-0 text-[#e8c46a]" /><span><strong>New: holiday video cards.</strong> Your photos, holiday music and a voice reading your message. Birthday and Valentine's cards too. Your first card is free.</span></p>
            <Link href="/holiday-card" onClick={() => trackCTA("holiday_banner", "open_holiday", "Make a holiday card")} data-testid="link-holiday-banner">
              <Button size="sm" className="rounded-full bg-[#e8c46a] text-black hover:bg-[#f0d080]">Make a holiday card <ArrowRight className="ml-1 h-4 w-4" /></Button>
            </Link>
          </div>
        </section>}

        {/* What audio do you have? */}
        <section className="border-b border-white/5 bg-black py-14 md:py-20" aria-labelledby="audio-paths-title">
          <div className="container mx-auto max-w-6xl px-4">
            <h2 id="audio-paths-title" className="mb-2 text-center text-3xl font-extrabold tracking-tight md:text-4xl">What audio do you have?</h2>
            <p className="mb-8 text-center text-white/60">Pick a starting point. You can mix them in one project later.</p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="group-creation-paths">
              {AUDIO_PATHS.map((p) => (
                <Link
                  key={p.id}
                  href={isAuthenticated ? p.to : buildAuthUrl("/register", { returnTo: p.to })}
                  onClick={() => trackCTA("audio_paths", p.action, p.title)}
                  data-testid={`link-path-${p.id}`}
                  className="group flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-5 transition-colors hover:border-primary/50 hover:bg-white/[0.08]"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/15">
                    <p.icon className="h-5 w-5 text-primary" />
                  </div>
                  <span className="text-lg font-semibold">{p.title}</span>
                  <span className="text-sm leading-snug text-white/60">{p.desc}</span>
                  <span className="mt-auto flex items-center pt-2 text-sm font-medium text-primary">
                    {p.cta} <ArrowRight className="ml-1 h-4 w-4 transition-transform group-hover:translate-x-1" />
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section className="border-b border-white/5 bg-black py-14 md:py-20">
          <div className="container mx-auto max-w-5xl px-4">
            <h2 className="mb-8 text-center text-3xl font-extrabold tracking-tight md:text-4xl">How it works</h2>
            <ol className="grid gap-4 md:grid-cols-3">
              {STEPS.map((s, i) => (
                <li key={s.title} className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
                  <div className="mb-3 flex items-center gap-3">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-electric text-sm font-bold">{i + 1}</span>
                    <s.icon className="h-5 w-5 text-white/70" />
                  </div>
                  <h3 className="mb-1 font-semibold">{s.title}</h3>
                  <p className="text-sm text-white/60">{s.desc}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* New: presenter layouts */}
        <section className="border-b border-white/5 bg-black py-14 md:py-20">
          <div className="container mx-auto flex max-w-5xl flex-col items-center gap-8 px-4 md:flex-row">
            <div className="flex-1">
              <span className="mb-3 inline-block rounded-full bg-primary/15 px-3 py-1 text-xs font-semibold text-primary">New in Creator Studio</span>
              <h2 className="mb-3 text-3xl font-extrabold tracking-tight md:text-4xl">Put yourself on screen</h2>
              <p className="mb-5 text-white/65">
                Make a video, open it in Creator Studio, and add your photo or camera recording as the presenter. Record your commentary, pick a layout, and your story plays alongside you.
              </p>
              <ul className="mb-6 space-y-2 text-sm text-white/75">
                {["Corner circle or corner window", "50/50 split screen for explainers and interviews", "Stacked layout for Shorts and Reels"].map((item) => (
                  <li key={item} className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-primary" />{item}</li>
                ))}
              </ul>
              <Link href={studioHref} onClick={() => trackCTA("presenter", "open_editor", "Try presenter layouts")} data-testid="link-presenter-try">
                <Button className="rounded-full bg-white text-black hover:bg-white/90">Try presenter layouts <ArrowRight className="ml-1 h-4 w-4" /></Button>
              </Link>
            </div>
            {/* Frames from a real Creator Studio export: AI news scenes with a presenter image overlay. */}
            <div className="grid w-full max-w-md gap-3" data-testid="presenter-demo">
              {[
                ["/presenter-circle.jpg", "Corner circle", "A presenter in a corner circle over AI traffic news footage"],
                ["/presenter-split.jpg", "50/50 split", "A presenter on the left half, a news story on the right half"],
              ].map(([src, label, alt]) => (
                <figure key={src} className="relative overflow-hidden rounded-2xl border border-white/10 bg-black">
                  <img src={src} alt={alt} loading="lazy" className="aspect-video w-full object-cover" />
                  <figcaption className="absolute left-2 top-2 rounded-full bg-black/70 px-2.5 py-0.5 text-xs font-semibold text-white">{label}</figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>

        {/* New: narration, subtitles, cards and brand */}
        <section className="border-b border-white/5 bg-black py-14 md:py-20" data-testid="section-studio-new">
          <div className="container mx-auto max-w-5xl px-4">
            <div className="mb-8 text-center">
              <span className="mb-3 inline-block rounded-full bg-primary/15 px-3 py-1 text-xs font-semibold text-primary">New in Creator Studio</span>
              <h2 className="mb-2 text-3xl font-extrabold tracking-tight md:text-4xl">Narrate it, caption it, brand it</h2>
              <p className="mx-auto max-w-2xl text-white/65">Everything a faceless or story channel needs, in one editor.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {STUDIO_NEW.map((f) => (
                <div key={f.title} className="flex gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                  <f.icon className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                  <div>
                    <h3 className="mb-1 font-semibold">{f.title}</h3>
                    <p className="text-sm text-white/65">{f.desc}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-8 text-center">
              <Link href={studioHref} onClick={() => trackCTA("studio_new", "open_editor", "Try the new tools")} data-testid="link-studio-new-try">
                <Button className="rounded-full bg-white text-black hover:bg-white/90">Try the new tools <ArrowRight className="ml-1 h-4 w-4" /></Button>
              </Link>
            </div>
          </div>
        </section>

        {/* Made with AIBeatSync */}
        <section className="border-b border-white/5 bg-black py-14 md:py-20">
          <div className="container mx-auto max-w-5xl px-4">
            <h2 className="mb-8 text-center text-3xl font-extrabold tracking-tight md:text-4xl">Made with AIBeatSync</h2>
            <div className="grid grid-cols-3 gap-3 md:gap-5">
              {GALLERY.map((src) => (
                <div key={src} className="aspect-[9/16] overflow-hidden rounded-2xl border border-white/10 bg-white/5">
                  <video src={src} muted loop playsInline autoPlay preload="metadata" className="h-full w-full object-cover" />
                </div>
              ))}
            </div>
            <p className="mt-4 text-center text-xs text-white/45">Example outputs. Results vary by audio, prompt and settings.</p>
          </div>
        </section>

        {/* Pricing teaser + FAQ */}
        <section className="border-b border-white/5 bg-black py-14 md:py-20">
          <div className="container mx-auto max-w-3xl px-4">
            <div className="mb-10 rounded-2xl border border-primary/25 bg-primary/10 p-6 text-center">
              <h2 className="mb-2 text-2xl font-extrabold tracking-tight">Start free. Upgrade when you're ready.</h2>
              <p className="mb-4 text-white/70">150 free credits to start. Plans from $20/month, credit packs from $5.</p>
              <Link href="/pricing" onClick={() => trackCTA("pricing_teaser", "view_pricing", "See pricing")} data-testid="link-pricing-teaser">
                <Button variant="outline" className="rounded-full border-white/20 bg-white/5 text-white hover:bg-white/10">See pricing</Button>
              </Link>
            </div>
            <h2 className="mb-5 text-2xl font-extrabold tracking-tight">Questions</h2>
            <div className="divide-y divide-white/10 rounded-2xl border border-white/10" data-testid="group-faq">
              {FAQ.map((f) => (
                <details key={f.q} className="group p-5">
                  <summary className="cursor-pointer list-none font-medium marker:hidden">{f.q}</summary>
                  <p className="mt-2 text-sm leading-relaxed text-white/65">{f.a}</p>
                </details>
              ))}
            </div>
            {!isAuthenticated && (
              <details className="mt-4 text-xs text-white/55" onToggle={(e) => { if ((e.currentTarget as HTMLDetailsElement).open) track("offer_terms_expand", { location: "home_faq" }); }}>
                <summary className="cursor-pointer text-white/70 hover:text-white" data-testid="button-offer-terms">Free credit offer terms</summary>
                <div className="mt-2 space-y-1.5 leading-relaxed">
                  <p>{FREE_OFFER_COPY.example}</p>
                  <p>{FREE_OFFER_COPY.expiry}</p>
                  <p>{FREE_OFFER_COPY.videoExample}</p>
                  <p>{FREE_OFFER_COPY.music}</p>
                  <p>{FREE_OFFER_COPY.trialExtras}</p>
                  <p>{FREE_OFFER_COPY.afterTrial}</p>
                  <p>{FREE_OFFER_COPY.credits}</p>
                  <p>{FREE_OFFER_COPY.paid}</p>
                </div>
              </details>
            )}
          </div>
        </section>

        {/* Final call to action */}
        <section className="bg-black py-16 text-center">
          <div className="container mx-auto max-w-2xl px-4">
            <h2 className="mb-4 text-3xl font-extrabold tracking-tight md:text-4xl">Your next video starts with your audio.</h2>
            <Link href={startHref} onClick={() => trackCTA("footer_cta", "start_free", "Make your first video free")} data-testid="link-final-cta">
              <Button size="lg" className="rounded-full bg-gradient-electric px-8 text-base text-white shadow-glow hover:opacity-90">
                Make your first video free <ArrowRight className="ml-2 h-5 w-5" />
              </Button>
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
