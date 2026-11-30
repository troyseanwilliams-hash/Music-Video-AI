import { GENERATED_IMAGE_CREDITS_PER_VISUAL } from "@/lib/creditPricing";
import { HOLIDAY_AI_VOICE_CREDITS, HOLIDAY_CARD_CREDITS, HOLIDAY_MAX_PHOTOS, HOLIDAY_PRESET_VOICE_CREDITS, HOLIDAY_RECORDED_VOICE_CREDITS } from "@/lib/holidayCards";

const CARD = HOLIDAY_CARD_CREDITS;
const AI_PHOTO = GENERATED_IMAGE_CREDITS_PER_VISUAL;
const AI_VOICE = HOLIDAY_AI_VOICE_CREDITS;
const OWN_VOICE = HOLIDAY_RECORDED_VOICE_CREDITS;
const READY_VOICE = HOLIDAY_PRESET_VOICE_CREDITS;

/** Example cards: credits without a plan (after the free first card) and with one. */
export const CARD_COST_EXAMPLES = [
  { label: "3 of your photos + holiday music", extra: 0 },
  { label: "3 of your photos + ready-made voiced message", extra: READY_VOICE },
  { label: "3 of your photos + AI voice", extra: AI_VOICE },
  { label: "3 of your photos + your own voice", extra: OWN_VOICE },
  { label: "3 AI-made photos + AI voice", extra: 3 * AI_PHOTO + AI_VOICE },
].map((e) => ({ ...e, noPlan: CARD + e.extra, withPlan: e.extra }));

/** What a video card costs in credits, item by item, with worked examples. */
export function CardCostTable({ paid = false, open = false }: { paid?: boolean; open?: boolean }) {
  const cell = "py-1.5 pr-2";
  return (
    <details className="mt-3 rounded-lg border border-border bg-card/60 px-3 py-2 text-sm" open={open || undefined} data-testid="card-cost-table">
      <summary className="cursor-pointer font-semibold">What a card costs</summary>
      <table className="mt-2 w-full text-left text-xs sm:text-sm">
        <tbody className="divide-y divide-border/60">
          <tr><td className={cell}>The card itself</td><td className={`${cell} text-right`}>{paid ? "Free with your plan or pack" : <>First card free, then {CARD}</>}</td></tr>
          <tr><td className={cell}>Your own photos (up to {HOLIDAY_MAX_PHOTOS})</td><td className={`${cell} text-right`}>Free</td></tr>
          <tr><td className={cell}>AI-made photos</td><td className={`${cell} text-right`}>{AI_PHOTO} each</td></tr>
          <tr><td className={cell}>Holiday music</td><td className={`${cell} text-right`}>Free</td></tr>
          <tr><td className={cell}>Ready-made funny or sentimental message, already voiced</td><td className={`${cell} text-right`}>{READY_VOICE}</td></tr>
          <tr><td className={cell}>AI voice reads your message</td><td className={`${cell} text-right`}>{AI_VOICE}</td></tr>
          <tr><td className={cell}>Your own recorded voice, with captions</td><td className={`${cell} text-right`}>{OWN_VOICE}</td></tr>
        </tbody>
      </table>
      <p className="mt-3 text-xs font-semibold">Examples</p>
      <table className="mt-1 w-full text-left text-xs sm:text-sm">
        <thead>
          <tr className="text-muted-foreground">
            <th className={`${cell} font-medium`}>Card</th>
            {!paid && <th className={`${cell} text-right font-medium`}>No plan</th>}
            <th className={`${cell} text-right font-medium`}>{paid ? "Your cost" : "Plan or pack"}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60">
          {CARD_COST_EXAMPLES.map((e) => (
            <tr key={e.label}>
              <td className={cell}>{e.label}</td>
              {!paid && <td className={`${cell} text-right`}>{e.noPlan}</td>}
              <td className={`${cell} text-right`}>{e.withPlan === 0 ? "Free" : e.withPlan}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted-foreground">
        All amounts are credits. {paid ? "Your plan covers the card itself; voices and AI photos use credits." : <>Your first card skips the {CARD}-credit card fee, so 3 of your photos + AI voice costs just {AI_VOICE}. New accounts start with 150 free credits.</>}
      </p>
    </details>
  );
}
