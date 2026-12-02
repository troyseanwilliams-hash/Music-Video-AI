import { useEffect, useState } from "react";
import { PLAN_PROMOTIONS, planPromotionAt, type PlanPromotion } from "./cyberMonday";

const BOUNDARIES = [...new Set(PLAN_PROMOTIONS.flatMap((p) => [p.startsAt, p.endsAt]))].sort((a, b) => a - b);

/** Update open tabs at each offer boundary, also recovering when a tab wakes up. */
export function usePlanPromotion(subscriptionStatus?: string | null): PlanPromotion | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer: number;
    const refresh = () => {
      const current = Date.now();
      setNow(current);
      window.clearTimeout(timer);
      const nextBoundary = BOUNDARIES.find((boundary) => boundary > current);
      // Re-arm long deadlines rather than exceeding the browser's timeout limit.
      timer = window.setTimeout(refresh, Math.min(60_000, nextBoundary === undefined ? 60_000 : nextBoundary - current));
    };
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return planPromotionAt(now, subscriptionStatus);
}
