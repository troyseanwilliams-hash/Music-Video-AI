// Example images on the Create Images page. Each one was generated on
// AIBeatSync from exactly this prompt, style and size (one image, 9:16).
export interface ImageExample {
  style: "realistic" | "anime" | "cinematic" | "neon" | "fantasy" | "vintage";
  label: string;
  prompt: string;
  src: string;
}

export const IMAGE_EXAMPLES: ImageExample[] = [
  {
    style: "realistic",
    label: "Realistic",
    prompt: "A barista pouring latte art in a sunlit corner café, steam rising from the cup, warm morning light, shallow depth of field",
    src: "/examples/images/realistic.jpg",
  },
  {
    style: "anime",
    label: "Anime",
    prompt: "A girl with a red umbrella on a rooftop in a rainy neon city at night, glowing signs reflected in the puddles",
    src: "/examples/images/anime.jpg",
  },
  {
    style: "cinematic",
    label: "Cinematic",
    prompt: "A lone lighthouse on a rocky cliff during a storm, huge waves crashing below, lightning splitting the sky",
    src: "/examples/images/cinematic.jpg",
  },
  {
    style: "neon",
    label: "Neon Glow",
    prompt: "A DJ behind the decks in a packed club, laser beams and glowing neon lights, crowd with hands in the air",
    src: "/examples/images/neon.jpg",
  },
  {
    style: "fantasy",
    label: "Fantasy",
    prompt: "A floating island with waterfalls pouring into the clouds and a small castle on top, golden sunset light",
    src: "/examples/images/fantasy.jpg",
  },
  {
    style: "vintage",
    label: "Vintage",
    prompt: "A 1950s roadside diner at dusk with a red convertible parked out front, glowing neon sign, film grain",
    src: "/examples/images/vintage.jpg",
  },
];

// Character consistency: one reference image plus a numbered script that
// describes the character the same way in every scene. Generated on
// AIBeatSync with the "realistic" example above as the reference image.
export const CHARACTER_EXAMPLE = {
  style: "realistic" as const,
  reference: "/examples/images/realistic.jpg",
  results: [
    "/examples/images/character-1.jpg",
    "/examples/images/character-2.jpg",
    "/examples/images/character-3.jpg",
  ],
  script: [
    "1. The young man with tousled dark hair, a beige T-shirt and a dark brown apron unlocks the café door at sunrise, keys in hand",
    "2. The young man with tousled dark hair, a beige T-shirt and a dark brown apron smiles while handing a coffee to a customer at the counter",
    "3. The young man with tousled dark hair, a beige T-shirt and a dark brown apron sits on the café steps after closing, holding a cup, warm evening light",
  ].join("\n"),
};
