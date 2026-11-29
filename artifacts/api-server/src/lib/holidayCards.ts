/**
 * Holiday video cards: festive themes made in Creator Studio (the customer's
 * own photos, theme cards, an optional AI voice and theme music). No AI video
 * generation, so the only per-card cost is the narration.
 *
 * Trial accounts get one card in the classic theme with the "Made with
 * AIBeatSync" mark. Any plan or credit pack: unlimited cards, every theme, clean.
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
} as const;
export type HolidayTheme = keyof typeof HOLIDAY_THEMES;
export const HOLIDAY_THEME_IDS = Object.keys(HOLIDAY_THEMES) as [HolidayTheme, ...HolidayTheme[]];
/** The one theme trial accounts can use. */
export const TRIAL_HOLIDAY_THEME: HolidayTheme = "classic";
export const TRIAL_HOLIDAY_CARDS = 1;

export const holidayMusicPath = (theme: HolidayTheme) => `/objects/holiday-music/${theme}.mp3`;
export const isHolidayMusicPath = (path: string) =>
  HOLIDAY_THEME_IDS.some((theme) => holidayMusicPath(theme) === path);
