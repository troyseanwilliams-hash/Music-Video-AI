/**
 * Video cards (holidays, birthdays, Valentine's Day): themes made in Creator Studio (the customer's
 * own photos, theme cards, an optional AI voice and theme music). No AI video
 * generation, so the only per-card cost is the narration.
 *
 * Accounts without a plan or credit pack get their first card free, then pay
 * HOLIDAY_CARD_CREDITS per card from their credits (welcome credits count), in any theme,
 * and the final card shows a small "aibeatsync.com" (nothing over the video).
 * Any plan or credit pack: unlimited cards, every theme, clean.
 * Keep in sync with beatvision lib/holidayCards.ts.
 */
export const HOLIDAY_THEMES = {
  classic: {
    label: "Classic Christmas",
    music: "Warm, joyful instrumental Christmas music with sleigh bells, celesta and soft strings, cozy and festive, no vocals, gentle enough to talk over",
  },
  winter: {
    label: "Winter Wonderland",
    music: "Magical, sparkling winter instrumental with music box, glockenspiel, soft piano and airy strings, snowy and serene, no vocals",
  },
  hanukkah: {
    label: "Happy Hanukkah",
    music: "Warm, uplifting instrumental with klezmer clarinet, acoustic guitar and light percussion, celebratory and gentle, no vocals",
  },
  newyear: {
    label: "Happy New Year",
    music: "Elegant, celebratory instrumental with swing piano, brushed drums and light brass, sparkling and upbeat, no vocals",
  },
  cozy: {
    label: "Season's Greetings",
    music: "Cozy acoustic holiday instrumental with fingerpicked guitar, soft piano and light bells, warm fireside mood, no vocals",
  },
  birthday: {
    label: "Happy Birthday",
    music: "Bright, cheerful party instrumental with ukulele, hand claps, glockenspiel and bouncy bass, fun and celebratory, no vocals, gentle enough to talk over",
  },
  valentine: {
    label: "Valentine's Day",
    music: "Romantic, tender instrumental with soft piano, warm strings and light acoustic guitar, sweet and heartfelt, no vocals, gentle enough to talk over",
  },
  thankyou: {
    label: "Thank You",
    music: "Warm, heartfelt instrumental with soft piano, acoustic guitar and gentle strings, grateful and uplifting, no vocals, gentle enough to talk over",
  },
} as const;
export type HolidayTheme = keyof typeof HOLIDAY_THEMES;
export const HOLIDAY_THEME_IDS = Object.keys(HOLIDAY_THEMES) as [HolidayTheme, ...HolidayTheme[]];
/** The default theme. */
export const TRIAL_HOLIDAY_THEME: HolidayTheme = "classic";
/** Credits per card for accounts without a plan or credit pack (~$0.20). The voice is charged separately. */
export const HOLIDAY_CARD_CREDITS = 10;
/** Credits for a card voiced with the person's own recording (any account but admins). */
export const HOLIDAY_RECORDED_VOICE_CREDITS = 5;

/** True when a card's voice clip is the person's own recording (an upload), not AI narration. */
export function isRecordedVoice(clip: { role?: string; objectPath: string }, userId: string): boolean {
  return clip.role === "voice" && clip.objectPath.startsWith(`/objects/uploads/${userId}/`);
}

export const holidayMusicPath = (theme: HolidayTheme) => `/objects/holiday-music/${theme}.mp3`;
export const isHolidayMusicPath = (path: string) =>
  HOLIDAY_THEME_IDS.some((theme) => holidayMusicPath(theme) === path);
