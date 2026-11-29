// Ready-made messages for holiday video cards. The narrator reads the line,
// then the greeting for the chosen theme (for example "Happy Hanukkah!").
import { HOLIDAY_LOOKS, type HolidayTheme } from "./holidayCards";

export type GreetingGroup = "funny" | "sentimental";

export const GREETING_GROUPS: { id: GreetingGroup; label: string }[] = [
  { id: "funny", label: "Funny" },
  { id: "sentimental", label: "Funny & sentimental" },
];

export interface GreetingLine {
  id: number;
  group: GreetingGroup;
  text: string;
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

export const GREETING_LINES: GreetingLine[] = [
  ...FUNNY.map((text, i) => ({ id: i + 1, group: "funny" as const, text })),
  ...SENTIMENTAL.map((text, i) => ({ id: i + 21, group: "sentimental" as const, text })),
];

const CHRISTMAS_WORDS = /christmas|santa|carol|\btree\b|silent night|eggnog/i;

/** Lines that suit a theme. Christmas-specific lines are left out for Hanukkah. */
export function greetingLinesFor(theme: HolidayTheme, group: GreetingGroup): GreetingLine[] {
  return GREETING_LINES.filter((l) => l.group === group && (theme !== "hanukkah" || !CHRISTMAS_WORDS.test(l.text)));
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
