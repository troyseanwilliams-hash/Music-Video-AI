// Ready-made messages for video cards (holidays, birthdays, Valentine's Day). The narrator reads the line,
// then the greeting for the chosen theme (for example "Happy Hanukkah!").
import type { HolidayTheme } from "./holidayCards.js";

// Server copy of beatvision lib/holidayGreetings.ts, so ready-made voices are only
// ever recorded from these exact lines. holidayGreetings.test.ts checks the two match.
const HOLIDAY_LOOKS: Record<HolidayTheme, { headline: string }> = {
  classic: { headline: "Merry Christmas" },
  winter: { headline: "Happy Holidays" },
  hanukkah: { headline: "Happy Hanukkah" },
  newyear: { headline: "Happy New Year" },
  cozy: { headline: "Season's Greetings" },
  birthday: { headline: "Happy Birthday" },
  valentine: { headline: "Happy Valentine's Day" },
  thankyou: { headline: "Thank You" },
};

export type GreetingGroup = "funny" | "sentimental" | "cheeky";

export const GREETING_GROUPS: { id: GreetingGroup; label: string }[] = [
  { id: "funny", label: "Funny" },
  { id: "sentimental", label: "Sentimental" },
  { id: "cheeky", label: "Cheeky" },
];

export type Occasion = "holiday" | "birthday" | "valentine" | "thanks";

export interface GreetingLine {
  id: number;
  group: GreetingGroup;
  text: string;
  occasion?: Occasion; // holiday when unset
  /** Preserve the original cached recording's voice when a line changes tabs. */
  recordingGroup?: "funny" | "sentimental";
}

/** Which set of ready-made lines a theme uses. */
export function themeOccasion(theme: HolidayTheme): Occasion {
  return theme === "birthday" ? "birthday" : theme === "valentine" ? "valentine" : theme === "thankyou" ? "thanks" : "holiday";
}

const FUNNY = [
  "I'd like to thank my family for another year of material. This card is what you're getting instead of a group therapy invoice.",
  "This is a video card because my handwriting lost a fight with a grocery list sometime around 2019.",
  "Merry Christmas! Some assembly of joy required. Batteries and patience not included.",
  "Santa checked the list twice. We're all getting coal, but make it festive.",
  "I'm dreaming of a white Christmas — but if the white runs out, the red is already open.",
  "This year's Christmas budget was 'thoughts and prayers.' You're welcome.",
  "May your holidays be as stress-free as the instructions I didn't read for the toy I just assembled wrong.",
  "We put the 'fun' in dysfunctional family gathering. You're welcome for the entertainment.",
  "Christmas calories don't count. Science hasn't proven this, but my stretchy pants have strong opinions.",
  "Wishing you a holiday season with more peace on earth and fewer passwords to remember.",
  "This card cost more effort than it looks like. Please act accordingly impressed.",
  "May your lights untangle themselves, your tape be findable, and your scissors reappear like magic.",
  "I'm not saying the year was long, but my Christmas list just says 'a nap.'",
  "Here's to family: the people who know all your stories and still show up for dinner.",
  "Santa saw everyone's browsing history this year. The elves have requested hazard pay.",
  "Merry Christmas from our couch to yours — the official headquarters of this entire operation.",
  "May your holiday be filled with love, laughter, and at least one gift you don't have to return in January.",
  "We survived another year of group chats, reply-alls, and 'per my last email.' This card is our trophy.",
  "Wishing you the kind of Christmas where the smoke alarm is NOT part of the dinner entertainment.",
  "Joy to the world — and to whoever invented gift bags, the true hero of the season.",
];

const SENTIMENTAL = [
  "This card is my way of saying I thought about a real gift, and the thought was beautiful.",
  "Merry Christmas! If anyone asks, the cookies were homemade. The store and I have an understanding.",
  "May your holiday travel be short, your Wi-Fi be strong, and your relatives' opinions be brief.",
  "I'm at the age where my Christmas list and my grocery list are exactly the same list.",
  "Wishing you a silent night — mainly from the group chat.",
  "Santa's not the only one making a list. Mine's just people who replied-all this year.",
  "Here's to the real miracle of Christmas: everyone agreeing on a movie in under forty minutes.",
  "This video card has no glitter. You're welcome. Your floor is welcome.",
  "May your New Year bring you everything Christmas shopping took out of you.",
  "If this card feels short, remember: so was my holiday budget. We spent it on cheese.",
  "Merry Christmas to the people who've seen me in sweatpants and love me anyway.",
  "The tree is up, the lights are half-working, and morale is somehow high. That's Christmas.",
  "Wishing you leftovers that last longer than your New Year's resolutions.",
  "Some people train for marathons. I trained all year for the holiday buffet, and I am ready.",
  "This card comes with zero calories, zero assembly, and only mild emotional obligation.",
  "May your season be merry, your eggnog be strong, and your smoke detector stay out of it.",
  "I'm sending love, joy, and this card — because postage on love and joy got expensive.",
  "Here's to another year of pretending we know the words to the second verse of every carol.",
  "Christmas is the one time of year my snack drawer becomes a personality. Embrace it.",
  "From our home to yours: may your days be merry, your nights be restful, and your January be gentle.",
];

const BIRTHDAY_FUNNY = [
  "Another trip around the sun, and you still haven't asked for directions. We admire the commitment.",
  "Don't think of it as getting older. Think of it as leveling up with slightly louder knees.",
  "We wanted to get you something you didn't have, but you already have us. Lucky you.",
  "The candles cost more than the cake this year. That's not an insult, that's an achievement.",
  "Age is just a number. In your case, a number we've agreed not to say out loud.",
  "You're not old, you're vintage. Vintage is expensive and everyone wants one.",
  "We'd sing to you, but we love you too much to put you through that. Here's a video instead.",
  "Calories don't count on your birthday. We checked. Mostly with ourselves.",
  "May your cake be big, your naps be long, and your phone stay on silent all day.",
  "Today you're allowed to eat dessert first. Honestly, we never stopped you before.",
];

const BIRTHDAY_SENTIMENTAL = [
  "The world got a little brighter the day you were born, and it's been a better place ever since.",
  "Thank you for every laugh, every hug, and every time you showed up when it mattered.",
  "We hope this year brings you as much joy as you bring to everyone around you.",
  "Of all the gifts in our lives, you are one of the very best. Today we celebrate you.",
  "Here's to the memories we've made, and all the ones still waiting for us.",
  "You make ordinary days feel special. Today, we hope you feel just as special.",
  "May this year be full of good health, big dreams, and plenty of reasons to smile.",
  "We are so proud of who you are and so grateful you're in our lives.",
  "No matter how many candles are on the cake, you'll always light up the room more.",
  "Wishing you a day as wonderful as you are, and a year even better than the last.",
];

const VALENTINE_FUNNY = [
  "I love you more than coffee. Please don't tell the coffee, it's sensitive.",
  "You still laugh at my jokes, even the bad ones. Especially the bad ones. That's love.",
  "You're the only person I'd share my fries with. Okay, one fry. But it's a big deal.",
  "Roses are red, violets are blue, I made you a video because cards are expensive too.",
  "I'd fight a bear for you. A small bear. A polite bear. But still, a bear.",
  "Thank you for putting up with my snoring, my playlists, and my opinions on pizza toppings.",
  "We've been together long enough that 'I'm fine' is a full conversation. And I still love you.",
  "You're my favorite person to do absolutely nothing with.",
  "If loving you is wrong, I don't want to be right. I also don't want to do the dishes.",
  "I picked you over sleeping in, and if you know me, that's the highest honor there is.",
];

const VALENTINE_SENTIMENTAL = [
  "Every day with you is my favorite day. Thank you for being my person.",
  "You are my calm in the chaos, my laugh on hard days, and my home wherever we are.",
  "I fall in love with you a little more every year, and this year was no different.",
  "Thank you for loving me on my best days and holding my hand on the hard ones.",
  "Of all the places I've been, my favorite is right beside you.",
  "You make the ordinary moments feel like something worth remembering.",
  "My heart still skips when you walk in the room. I hope it always will.",
  "With you, I've found the kind of love I used to only read about.",
  "Thank you for every coffee, every kind word, and every little way you show you care.",
  "Wherever life takes us, I want to keep walking there with you.",
];

const THANKYOU_FUNNY = [
  "You did a thing. A genuinely helpful, above-and-beyond thing. This video is your trophy, it just doesn't fit on a shelf.",
  "I'd write you a proper thank-you note, but my handwriting peaked in third grade and it's been downhill ever since.",
  "You're officially on my list of favorite humans. It's a short list. There's you, and a dog I met once in 2019.",
  "Thanks for helping before I even finished asking. I was still doing the awkward build-up and you were already done.",
  "If gratitude were currency, you'd be set for life. Since it isn't, please accept this video and my eternal snack debt.",
  "You didn't have to help. You knew that, I knew that, and you helped anyway. That's the whole review. Five stars.",
];

const THANKYOU_SENTIMENTAL = [
  "Some people show up exactly when it matters. You're one of them, and I don't say that lightly.",
  "Thank you for your time, your kindness, and the way you made a hard week feel manageable.",
  "I may not say it often enough, but I notice everything you do, and I'm grateful for all of it.",
  "The help you gave mattered more than you know. This is me making sure you know.",
  "Good people are easy to spot: they're the ones holding the door for everyone else. Thank you for holding mine.",
  "Whatever comes next, I go into it lighter because of you. Thank you, truly.",
];

const extra = (texts: string[], start: number, group: GreetingGroup, occasion: Occasion) =>
  texts.map((text, i) => ({ id: start + i, group, text, occasion }));

const ORIGINAL_GREETING_LINES: GreetingLine[] = [
  ...FUNNY.map((text, i) => ({ id: i + 1, group: "funny" as const, text })),
  ...SENTIMENTAL.map((text, i) => ({ id: i + 21, group: "sentimental" as const, text })),
  ...extra(BIRTHDAY_FUNNY, 101, "funny", "birthday"),
  ...extra(BIRTHDAY_SENTIMENTAL, 111, "sentimental", "birthday"),
  ...extra(VALENTINE_FUNNY, 201, "funny", "valentine"),
  ...extra(VALENTINE_SENTIMENTAL, 211, "sentimental", "valentine"),
  ...extra(THANKYOU_FUNNY, 301, "funny", "thanks"),
  ...extra(THANKYOU_SENTIMENTAL, 311, "sentimental", "thanks"),
];

// Keep IDs and text unchanged: existing recordings and saved drafts use them.
const CHEEKY_IDS = new Set([1, 5, 6, 8, 15, 102, 104, 105, 106, 206, 207, 209]);
const WARM_HOLIDAY_IDS = new Set([14, 16, 31, 40]);
export const GREETING_LINES: GreetingLine[] = ORIGINAL_GREETING_LINES.map((line) => ({
  ...line,
  recordingGroup: line.group as "funny" | "sentimental",
  group: CHEEKY_IDS.has(line.id) ? "cheeky"
    : line.id <= 40 ? (WARM_HOLIDAY_IDS.has(line.id) ? "sentimental" : "funny")
    : line.id === 208 ? "sentimental" : line.group,
}));

const CHRISTMAS_WORDS = /christmas|santa|carol|\btree\b|silent night|eggnog/i;

/**
 * Lines that suit a theme: holiday lines for the holiday themes (Christmas
 * lines kept only for the Christmas theme itself), birthday lines for
 * birthdays and so on.
 */
export function greetingLinesFor(theme: HolidayTheme, group: GreetingGroup): GreetingLine[] {
  const occasion = themeOccasion(theme);
  return GREETING_LINES.filter((l) => l.group === group
    && (l.occasion ?? "holiday") === occasion
    && (theme === "classic" || !CHRISTMAS_WORDS.test(l.text)));
}

/** The greeting read at the end, e.g. "Merry Christmas!" */
export function spokenGreeting(theme: HolidayTheme): string {
  return `${HOLIDAY_LOOKS[theme].headline}!`;
}

/** True when the line already says the theme's greeting, e.g. "Merry Christmas". */
export function lineHasGreeting(line: GreetingLine, theme: HolidayTheme): boolean {
  return line.text.toLowerCase().includes(HOLIDAY_LOOKS[theme].headline.toLowerCase());
}

/**
 * The full message the narrator reads: the line, then the theme's greeting,
 * unless the line already says it.
 */
export function greetingMessage(line: GreetingLine, theme: HolidayTheme): string {
  return lineHasGreeting(line, theme) ? line.text : `${line.text} ${spokenGreeting(theme)}`;
}
