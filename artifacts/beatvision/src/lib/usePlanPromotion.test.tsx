// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CYBER_MONDAY, HOLIDAY_SALE } from "./cyberMonday";
import { usePlanPromotion } from "./usePlanPromotion";

describe("live promotion deadlines", () => {
  let root: Root;
  let container: HTMLDivElement;
  function Offer({ status }: { status?: string }) {
    const promotion = usePlanPromotion(status);
    return promotion ? <span>{promotion.code}</span> : null;
  }
  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });
  it("switches an open tab from Cyber Monday to Holiday at midnight Eastern on December 3", () => {
    vi.setSystemTime(CYBER_MONDAY.endsAt - 1_000);
    act(() => root.render(<Offer />));
    expect(container.textContent).toBe("CYBERMONDAY40");
    act(() => vi.advanceTimersByTime(1_000));
    expect(container.textContent).toBe("HOLIDAY25");
    expect(CYBER_MONDAY.code).toBe("CYBERMONDAY40");
  });
  it("shows Holiday, not an expired Cyber offer, on December 3", () => {
    vi.setSystemTime(new Date("2026-12-03T12:00:00-05:00"));
    act(() => root.render(<Offer />));
    expect(container.textContent).toBe("HOLIDAY25");
  });
  it("removes Holiday from an open tab immediately after the end of December 31 Eastern", () => {
    vi.setSystemTime(HOLIDAY_SALE.endsAt - 1_000);
    act(() => root.render(<Offer />));
    expect(container.textContent).toBe("HOLIDAY25");
    act(() => vi.advanceTimersByTime(1_000));
    expect(container.textContent).toBe("");
  });
  it.each([CYBER_MONDAY.startsAt, HOLIDAY_SALE.startsAt])("hides the active offer from paying subscribers at %s", (at) => {
    vi.setSystemTime(at);
    act(() => root.render(<Offer status="active" />));
    expect(container.textContent).toBe("");
  });
  it("updates a sleeping tab when it becomes visible after the offer ends", () => {
    vi.setSystemTime(HOLIDAY_SALE.startsAt);
    act(() => root.render(<Offer />));
    vi.setSystemTime(HOLIDAY_SALE.endsAt);
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(container.textContent).toBe("");
  });
});
