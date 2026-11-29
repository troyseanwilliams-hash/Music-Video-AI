import { getStarterCost } from "./starterVideo";

/** Keep the welcome dialog and empty dashboard aligned. Routes retain their existing guides. */
export const FIRST_CREATION_CHOICES = [
  {
    goal: "card",
    title: "Make a video card",
    description: "Your photos, a festive theme and a voice reading your message. Holidays, birthdays and Valentine's Day. Your first card is free.",
    href: "/holiday-card",
  },
  {
    goal: "montage",
    title: "Use my own media",
    description: "Edit your own clips and photos into a video in Creator Studio, with music, text and voiceover.",
    href: "/editor?guide=montage",
  },
  {
    goal: "generate",
    title: "Make a short AI video",
    description: `A guided 5-second vertical video for ${getStarterCost().total} credits, including its scene image. Use your music or start without audio. Approve the storyboard before spending.`,
    href: "/generate?guide=starter",
  },
] as const;
