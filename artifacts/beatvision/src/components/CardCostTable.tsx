import { GENERATED_IMAGE_CREDITS_PER_VISUAL } from "@/lib/creditPricing";
import {
  HOLIDAY_AI_VOICE_CREDITS, HOLIDAY_CARD_CREDITS, HOLIDAY_MAX_PHOTOS,
  HOLIDAY_ALTERNATE_PRESET_VOICE_CREDITS, HOLIDAY_RECORDED_VOICE_CREDITS,
} from "@/lib/holidayCards";

const CARD = HOLIDAY_CARD_CREDITS;
const AI_PHOTO = GENERATED_IMAGE_CREDITS_PER_VISUAL;
const AI_VOICE = HOLIDAY_AI_VOICE_CREDITS;
const OWN_VOICE = HOLIDAY_RECORDED_VOICE_CREDITS;
const ALTERNATE_READY_VOICE = HOLIDAY_ALTERNATE_PRESET_VOICE_CREDITS;

/** Worked costs distinguish the welcome card from cards made later without a plan. */
export const CARD_COST_EXAMPLES = [
  { label: "3 of your photos + holiday music", extra: 0 },
  { label: "3 of your photos + ready-made voiced message", extra: 0 },
  { label: "3 of your photos + alternate recorded voice", extra: ALTERNATE_READY_VOICE },
  { label: "3 of your photos + AI voice", extra: AI_VOICE },
  { label: "3 of your photos + your own voice", extra: OWN_VOICE },
  { label: "3 AI-made photos + AI voice", extra: 3 * AI_PHOTO + AI_VOICE },
].map((example) => ({
  ...example,
  firstCard: example.extra,
  laterFreeTier: CARD + example.extra,
  withPlanOrPack: example.extra,
}));

/** What a video card costs in credits, item by item, with worked examples. */
export function CardCostTable({ paid = false, firstFree = false, open = false }: { paid?: boolean; firstFree?: boolean; open?: boolean }) {
  const cell = "py-1.5 pr-2";
  const cardCostDescription = paid || firstFree ? "Free" : `${CARD} credits per card`;
  return (
    <details className="mt-3 rounded-lg border border-border bg-card/60 px-3 py-2 text-sm" open={open || undefined} data-testid="card-cost-table">
      <summary className="cursor-pointer font-semibold">What a card costs</summary>
      <table className="mt-2 w-full text-left text-xs sm:text-sm">
        <tbody className="divide-y divide-border/60">
          <tr><td className={cell}>The card itself</td><td className={`${cell} text-right`}>{cardCostDescription}</td></tr>
          <tr><td className={cell}>Your own photos (up to {HOLIDAY_MAX_PHOTOS})</td><td className={`${cell} text-right`}>Free</td></tr>
          <tr><td className={cell}>AI-made photos</td><td className={`${cell} text-right`}>{AI_PHOTO} each</td></tr>
          <tr><td className={cell}>Holiday music</td><td className={`${cell} text-right`}>Free</td></tr>
          <tr><td className={cell}>Ready-made funny, sentimental or cheeky message, already voiced</td><td className={`${cell} text-right`}>Free</td></tr>
          <tr><td className={cell}>Alternate recorded male voice</td><td className={`${cell} text-right`}>{ALTERNATE_READY_VOICE}</td></tr>
          <tr><td className={cell}>AI voice reads your message</td><td className={`${cell} text-right`}>{AI_VOICE}</td></tr>
          <tr><td className={cell}>Your own recorded voice, with captions</td><td className={`${cell} text-right`}>{OWN_VOICE}</td></tr>
        </tbody>
      </table>
      <p className="mt-3 text-xs font-semibold">Examples</p>
      <table className="mt-1 w-full text-left text-xs sm:text-sm">
        <thead>
          <tr className="text-muted-foreground">
            <th className={`${cell} font-medium`}>Card</th>
            <th className={`${cell} text-right font-medium`}>First card</th>
            <th className={`${cell} text-right font-medium`}>Later, no plan</th>
            <th className={`${cell} text-right font-medium`}>Plan or pack</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60">
          {CARD_COST_EXAMPLES.map((example) => (
            <tr key={example.label}>
              <td className={cell}>{example.label}</td>
              <td className={`${cell} text-right`}>{example.firstCard === 0 ? "Free" : example.firstCard}</td>
              <td className={`${cell} text-right`}>{example.laterFreeTier}</td>
              <td className={`${cell} text-right`}>{example.withPlanOrPack === 0 ? "Free" : example.withPlanOrPack}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted-foreground">
        All amounts are credits. {paid
          ? "Your plan or pack covers the card itself; optional AI photos and voices use credits."
          : firstFree
            ? <>Your welcome card skips the {CARD}-credit card fee. The default ready-made voice is free; later cards use {CARD} credits plus any extras.</>
            : <>Your first card skips the {CARD}-credit card fee. The default ready-made voice is free; later cards use {CARD} credits plus any extras.</>}
      </p>
    </details>
  );
}
