// The same route metadata is used by the SPA and by the static HTML build.
// Keep canonical URLs on the verified production origin, never the preview host.
export const SITE_ORIGIN = "https://aibeatsync.com";
export const SHARE_IMAGE = `${SITE_ORIGIN}/opengraph.jpg`;

export interface RouteSeo {
  title: string;
  description: string;
  path: string;
  noindex?: boolean;
  /** Link-preview image (absolute URL); defaults to SHARE_IMAGE. */
  image?: string;
  imageAlt?: string;
}

/** A frame from the example video card (720x1280), a static file on the site. */
export const CARD_SHARE_IMAGE = `${SITE_ORIGIN}/card-example.jpg`;

export const publicRouteSeo: Record<string, RouteSeo> = {
  "/": {
    path: "/",
    title: "Holiday Video Cards & Audio-to-Video Maker | AIBeatSync",
    description: "Make a holiday video card in a minute: your photos, holiday music and a warm voice reading your message. Your first card is free. Or turn any song, podcast or script into short videos.",
  },
  "/images": {
    path: "/images",
    title: "AI Image Generator for Video Projects | AIBeatSync",
    description: "Create AI images from your prompts and build visuals for music videos and stories. Choose a style, review scenes and bring your ideas to life with AIBeatSync.",
  },
  "/soundtracks": {
    path: "/soundtracks",
    title: "AI Music Generator & Soundtracks | AIBeatSync",
    description: "Make original AI soundtracks for your creative projects. Describe the mood, add your own lyrics and generate music to use in videos with AIBeatSync.",
  },
  "/generate": {
    path: "/generate",
    title: "AI Music Video Generator | AIBeatSync",
    description: "Upload a track and create a music video with AIBeatSync. Build visual scenes from your ideas, explore styles and sync your video to the sound of your music.",
  },
  "/holiday-card": {
    path: "/holiday-card",
    title: "Holiday, Birthday & Valentine's Video Cards | AIBeatSync",
    description: "Turn your photos into a narrated video card in minutes, for the holidays, birthdays or Valentine's Day. Pick a theme, write a message, choose a voice or record your own. Your first card is free.",
    image: CARD_SHARE_IMAGE,
    imageAlt: "A video card: family photos with a Merry Christmas title and a narrated message",
  },
  "/gift": {
    path: "/gift",
    title: "Gift an AIBeatSync Plan | AIBeatSync",
    description: "Give a creator 1, 3 or 12 months of AIBeatSync Starter or Pro. One payment, a gift code by email, and nothing renews.",
  },
  "/pricing": {
    path: "/pricing",
    title: "AI Video, Image & Music Pricing | AIBeatSync",
    description: "Get 150 free credits when you create your AIBeatSync account. That's about 21 AI images, or a short video clip plus a few images. No card needed. Explore plans for music, images and video.",
  },
  // /gallery is the signed-in customer's library, not the public community gallery.
  "/gallery": {
    path: "/gallery",
    title: "Your Video & Image Gallery | AIBeatSync",
    description: "View and manage your own AIBeatSync videos, images and creative projects in your private gallery.",
    noindex: true,
  },
  "/login": {
    path: "/login",
    title: "Sign In to Your Account | AIBeatSync",
    description: "Sign in to AIBeatSync to manage your creative projects, credits, videos and subscription.",
    noindex: true,
  },
  "/register": {
    path: "/register",
    title: "Create Your AIBeatSync Account | AIBeatSync",
    description: "Get 150 free credits when you create your AIBeatSync account. That's about 21 AI images, or a short video clip plus a few images. No card needed.",
    noindex: true,
  },
  "/explore": {
    path: "/explore",
    title: "Explore Community AI Videos & Images | AIBeatSync",
    description: "Browse public AI music videos, images and music shared by the AIBeatSync community. Discover creative work and ideas from other creators.",
  },
  "/nbnf": {
    path: "/nbnf",
    title: "Podcast to Short Clips | AIBeatSync",
    description: "Upload an episode and get captioned highlight videos for TikTok, Reels and Shorts, with you on screen if you like.",
  },
  "/sot": {
    path: "/sot",
    title: "Script to Story Video | AIBeatSync",
    description: "Paste your story. AIBeatSync adds narration, AI scenes and captions for a ready-to-post story video.",
  },
  // Landing, help and legal pages. These also come out as static HTML, so search
  // engines see each page's own title, description and canonical before any script runs.
  "/ai-music-video-generator": {
    path: "/ai-music-video-generator",
    title: "AI Music Video Generator — Turn a Song Into a Video | AIBeatSync",
    description: "Turn any song into a cinematic, beat-synced AI music video in minutes. Upload a track or generate one, pick a style, and download a video ready for YouTube, TikTok, and Reels.",
  },
  "/ai-lyric-video": {
    path: "/ai-lyric-video",
    title: "AI Lyric Video Maker — Add Animated Lyrics to Your Song | AIBeatSync",
    description: "Make a lyric video from your song with AI. Generate a beat-synced music video and burn in karaoke-style animated lyrics — synced to the beat and ready to post.",
  },
  "/instrumental-generator": {
    path: "/instrumental-generator",
    title: "AI Instrumental Generator — Royalty-Free Beats | AIBeatSync",
    description: "Generate royalty-free instrumental music with AI using credits. New accounts get 150 free credits; unused welcome credits expire when the 7-day trial ends.",
  },
  "/suno-to-video": {
    path: "/suno-to-video",
    title: "Suno to Video — Turn Your Suno Song Into an AI Music Video | AIBeatSync",
    description: "Made a song in Suno? Turn it into a cinematic, beat-synced AI music video. Paste your Suno link or upload the track, pick a style, and export for YouTube, TikTok, and Reels.",
  },
  "/podcast-to-video": {
    path: "/podcast-to-video",
    title: "Podcast to Video — Turn Your Episode Into an AI Music Video | AIBeatSync",
    description: "Made an episode on AIPodSync (or recorded your own)? Turn the audio into a cinematic AI video — upload the file, pick a style, and export for YouTube, TikTok, and Reels.",
  },
  "/slideshow-maker": {
    path: "/slideshow-maker",
    title: "AI Slideshow Maker — Turn Photos Into a Video With Music | AIBeatSync",
    description: "Turn your photos into a beautiful slideshow video with music and smooth transitions. Perfect for weddings, events, and work presentations — no editing skills needed. Free to start.",
  },
  "/wedding-slideshow-maker": {
    path: "/wedding-slideshow-maker",
    title: "Wedding Slideshow Maker — Photos to a Video With Music | AIBeatSync",
    description: "Make a beautiful wedding slideshow from your photos in minutes. Add music and smooth transitions and export a video to share — no editing skills needed. Free to start.",
  },
  "/capcut-alternative": {
    path: "/capcut-alternative",
    title: "A Simpler CapCut Alternative — AI Video & Slideshow Editor | AIBeatSync",
    description: "Looking for a CapCut alternative? AIBeatSync's Creator Studio is a simple, AI-powered editor for slideshows, music videos, and social clips — timeline editing, music, transitions, and one-click social exports.",
  },
  "/suno": {
    path: "/suno",
    title: "Suno to Music Video | AIBeatSync",
    description: "Import a public Suno song and create a beat-synced AI music video. Review generation costs before you start; lyric overlays are optional.",
  },
  "/spotify-canvas": {
    path: "/spotify-canvas",
    title: "Spotify Canvas Maker | AIBeatSync",
    description: "Make a looping Spotify Canvas for your track in one click. AI-generated 9:16 visuals synced to your music — ready to upload in Spotify for Artists.",
  },
  "/partners": {
    path: "/partners",
    title: "YouTube Partners | AIBeatSync",
    description: "Watch our YouTube channels, and apply to the AIBeatSync YouTube Partner program: free monthly credits to make videos for your channel.",
  },
  "/tutorial/script-to-video": {
    path: "/tutorial/script-to-video",
    title: "Script to Video Tutorial: Overlays, Music & Captions | AIBeatSync",
    description: "Step-by-step guide to Creator Studio: add your main video, layer overlays, time background music and text, then export for TikTok, Reels and Shorts.",
  },
  "/support": {
    path: "/support",
    title: "Help & Support | AIBeatSync",
    description: "Get help with AIBeatSync videos, credits, billing and your account. Send us a ticket and we'll get back to you.",
  },
  "/terms": {
    path: "/terms",
    title: "Terms of Service | AIBeatSync",
    description: "The terms that apply when you use AIBeatSync to create AI videos, images and music.",
  },
  "/privacy": {
    path: "/privacy",
    title: "Privacy Policy | AIBeatSync",
    description: "How AIBeatSync collects, uses and protects your information.",
  },
  "/dmca": {
    path: "/dmca",
    title: "DMCA & Copyright Policy | AIBeatSync",
    description: "How to report content on AIBeatSync that you believe infringes your copyright, and how we respond.",
  },
  "/hip-hop-music-video-generator": {
    path: "/hip-hop-music-video-generator",
    title: "Hip-Hop Music Video Generator — AI Hip-Hop Videos | AIBeatSync",
    description: "Turn your Hip-Hop track into a cinematic, beat-synced AI music video. Upload or generate a Hip-Hop song, pick a look, and export visuals ready for YouTube, TikTok, and Reels.",
  },
  "/edm-music-video-generator": {
    path: "/edm-music-video-generator",
    title: "EDM Music Video Generator — AI EDM Videos | AIBeatSync",
    description: "Turn your EDM track into a cinematic, beat-synced AI music video. Upload or generate a EDM song, pick a look, and export visuals ready for YouTube, TikTok, and Reels.",
  },
  "/rock-music-video-generator": {
    path: "/rock-music-video-generator",
    title: "Rock Music Video Generator — AI Rock Videos | AIBeatSync",
    description: "Turn your Rock track into a cinematic, beat-synced AI music video. Upload or generate a Rock song, pick a look, and export visuals ready for YouTube, TikTok, and Reels.",
  },
  "/pop-music-video-generator": {
    path: "/pop-music-video-generator",
    title: "Pop Music Video Generator — AI Pop Videos | AIBeatSync",
    description: "Turn your Pop track into a cinematic, beat-synced AI music video. Upload or generate a Pop song, pick a look, and export visuals ready for YouTube, TikTok, and Reels.",
  },
  "/country-music-video-generator": {
    path: "/country-music-video-generator",
    title: "Country Music Video Generator — AI Country Videos | AIBeatSync",
    description: "Turn your Country track into a cinematic, beat-synced AI music video. Upload or generate a Country song, pick a look, and export visuals ready for YouTube, TikTok, and Reels.",
  },
  "/lofi-music-video-generator": {
    path: "/lofi-music-video-generator",
    title: "Lo-Fi Music Video Generator — AI Lo-Fi Videos | AIBeatSync",
    description: "Turn your Lo-Fi track into a cinematic, beat-synced AI music video. Upload or generate a Lo-Fi song, pick a look, and export visuals ready for YouTube, TikTok, and Reels.",
  },
};

const privatePaths = new Set([
  "/editor", "/dashboard", "/prompt-studio", "/settings", "/redeem",
  "/forgot-password", "/reset-password", "/confirm-email", "/admin", "/admin/runway-lipsync",
  "/suite", "/podcast",
]);

// Pages that still set their own title and description in the browser.
export const legacyPublicPaths = new Set(["/lyric-sync"]);

export function seoForPath(pathname: string): RouteSeo {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/signup") return publicRouteSeo["/register"];
  if (publicRouteSeo[path]) return publicRouteSeo[path];
  if (privatePaths.has(path) || /^(\/(?:admin|jobs|s|image|podcast)\/)/.test(path)) {
    return {
      path,
      title: "Your AIBeatSync Studio | AIBeatSync",
      description: "Your AIBeatSync account and creative projects.",
      noindex: true,
    };
  }
  if (legacyPublicPaths.has(path)) {
    return {
      path,
      title: "AIBeatSync | Creative Tools for Music and Video",
      description: "Explore AIBeatSync's creative tools for music and video.",
    };
  }
  // Existing marketing and legal routes still retain their own page metadata.
  // Unrecognized paths must never accidentally inherit the indexable home page.
  return {
    path,
    title: "AIBeatSync | Page",
    description: "Explore AIBeatSync's creative tools for music and video.",
    noindex: true,
  };
}

export function applyRouteSeo(seo: RouteSeo, doc: Document = document): void {
  doc.title = seo.title;
  const canonical = SITE_ORIGIN + seo.path;
  const upsertMeta = (key: "name" | "property", name: string, value: string) => {
    const matches = doc.head.querySelectorAll<HTMLMetaElement>(`meta[${key}="${name}"]`);
    const element = matches[0] ?? doc.createElement("meta");
    for (const duplicate of Array.from(matches).slice(1)) duplicate.remove();
    element.setAttribute(key, name);
    element.content = value;
    if (!element.parentNode) doc.head.appendChild(element);
  };
  const canonicals = doc.head.querySelectorAll<HTMLLinkElement>('link[rel="canonical"]');
  const link = canonicals[0] ?? doc.createElement("link");
  for (const duplicate of Array.from(canonicals).slice(1)) duplicate.remove();
  link.rel = "canonical";
  link.href = canonical;
  if (!link.parentNode) doc.head.appendChild(link);
  upsertMeta("name", "description", seo.description);
  upsertMeta("name", "robots", seo.noindex ? "noindex, nofollow" : "index, follow, max-image-preview:large");
  upsertMeta("property", "og:title", seo.title);
  upsertMeta("property", "og:description", seo.description);
  upsertMeta("property", "og:url", canonical);
  upsertMeta("property", "og:image", seo.image ?? SHARE_IMAGE);
  upsertMeta("property", "og:type", "website");
  upsertMeta("name", "twitter:title", seo.title);
  upsertMeta("name", "twitter:description", seo.description);
  upsertMeta("name", "twitter:image", seo.image ?? SHARE_IMAGE);
  upsertMeta("name", "twitter:card", "summary_large_image");
}

export function renderRouteHtml(html: string, seo: RouteSeo): string {
  const canonical = SITE_ORIGIN + seo.path;
  const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  return html
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${escape(seo.title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(")/, `$1${escape(seo.description)}$2`)
    .replace(/(<meta name="robots" content=")[^"]*(")/, `$1${seo.noindex ? "noindex, nofollow" : "index, follow, max-image-preview:large"}$2`)
    .replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${escape(canonical)}$2`)
    .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${escape(canonical)}$2`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${escape(seo.title)}$2`)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${escape(seo.description)}$2`)
    .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${escape(seo.title)}$2`)
    .replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${escape(seo.description)}$2`)
    .replace(/(<meta property="og:image" content=")[^"]*(")/, `$1${escape(seo.image ?? SHARE_IMAGE)}$2`)
    .replace(/(<meta name="twitter:image" content=")[^"]*(")/, `$1${escape(seo.image ?? SHARE_IMAGE)}$2`)
    // A route's own image has its own size; drop the default image's dimensions.
    .replace(/\s*<meta property="og:image:(?:width|height)" content="[^"]*" \/>/g, seo.image ? "" : "$&")
    .replace(/(<meta (?:property="og:image:alt"|name="twitter:image:alt") content=")[^"]*(")/g, (m, a, b) => seo.imageAlt ? `${a}${escape(seo.imageAlt)}${b}` : m);
}