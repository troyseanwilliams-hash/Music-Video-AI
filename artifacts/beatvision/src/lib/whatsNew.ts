export interface ReleaseNote {
  id: string;
  date: string;
  isoDate: string;
  title: string;
  summary: string;
  items: { heading: string; body: string }[];
  links: { label: string; href: string }[];
}

export const MONTAGE_TIMELINE_LIMIT_MINUTES = 30;
export const MONTAGE_MAX_RESOLUTION = "1080p";

/** Only implemented, shipped functionality belongs here. Do not add backdated entries. */
export const RELEASE_NOTES: ReleaseNote[] = [
  {
    id: "2026-11-28-narration-subtitles-brand",
    date: "November 28, 2026",
    isoDate: "2026-11-28",
    title: "Narration, timed subtitles, cards and your own brand",
    summary:
      "Creator Studio can now narrate your video, caption it in time with the voice, add designed cards, and stamp your channel's watermark. Story videos on the Generate page get the same subtitles.",
    items: [
      { heading: "AI narration and voiceover", body: "Open the Audio tab and write a script with one of 38 AI voices, or record or upload your own voice. Choose where it starts and how long it plays. Other audio is lowered while it speaks, or muted if you prefer." },
      { heading: "Subtitles timed to the voice", body: "Tick Add subtitles timed to the voice before creating a narration. Each line appears as it is spoken, in the preview and the export, and moves with the clip. Story videos on Generate get them too. Starter, Pro and Studio plans." },
      { heading: "Title and info cards", body: "In the Overlay tab, add title, data, big-number, name-bar and credit cards. Pick a colour set or your own colours, preview them, and place them at the playhead." },
      { heading: "Your watermark", body: "Stamp your channel name or logo in any corner, at the size and strength you choose. It shows in the preview and on every frame of the export. Any plan or credit pack." },
      { heading: "Brand kit", body: "Save your watermark, card colours and default narrator voice to your account so every new project starts with them. Any plan or credit pack." },
    ],
    links: [
      { label: "Open Creator Studio", href: "/editor" },
      { label: "Make a narrated story video", href: "/generate?guide=narration" },
      { label: "See plans", href: "/pricing" },
    ],
  },
  {
    id: "2026-11-09-montage-commentary",
    date: "November 9, 2026",
    isoDate: "2026-11-09",
    title: "Timed video and image overlays in Creator Studio",
    summary:
      "Layer multiple video clips, static images, and text cards over your main video. Each overlay has its own start time and duration, saved with the project and used in the final render. Simple single-track editing works exactly as before; overlays are optional.",
    items: [
      { heading: "Video and image overlays", body: "Open Overlays & text cards, then Upload overlay clip, Upload image, or Use existing media. Images support PNG, JPEG, and WebP. Add up to 100 overlays per project, with up to 4 visible at once. New items start at the playhead." },
      { heading: "Commentary or Reaction layouts", body: "Commentary fills the frame with the clip centred and a blurred copy behind it. Reaction right and Reaction left place a smaller window you can drag to move and resize from its corner handle in the preview." },
      { heading: "Exact timing", body: "Set Starts at, Duration and Skip into clip, snap a clip to the playhead with At playhead, or use End with main video. Overlay bars can also be dragged along the layer timeline." },
      { heading: "Independent overlay sound", body: "Each overlay has its own volume, so you can manually lower or mute a reaction clip without changing your main video's volume." },
      { heading: "Text cards", body: "Add text card for titles, quotes and fact cards. Text does not wrap automatically; press Enter where you want a new line, and the export matches the preview." },
      { heading: "Saved with your project", body: "Save and Save as keep overlays and text cards with the project, so you can reopen and keep editing." },
      { heading: "Limits", body: "Creator Studio exports at up to 1080p and supports timelines up to 30 minutes. The 30-minute limit applies to Creator Studio only; AI video generation keeps its own separate length limits and credit estimates." },
      { heading: "Rights and watermarks", body: "Clips are shown in full by default, including any watermark already in the source. Only use footage you own or are licensed to use, and confirm content rights before exporting." },
    ],
    links: [
      { label: "Open Creator Studio", href: "/editor" },
      { label: "Start the commentary walkthrough", href: "/editor?guide=commentary" },
      { label: "Read the tutorial", href: "/tutorial/script-to-video#commentary-overlays" },
    ],
  },
];
