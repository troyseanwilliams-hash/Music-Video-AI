// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CYBER_MONDAY, HOLIDAY_SALE } from "@/lib/cyberMonday";
import { CyberMondayBanner } from "./CyberMondayBanner";

const writeText = vi.fn().mockResolvedValue(undefined);
const trackEvent = vi.fn();
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("@/lib/analytics", () => ({ trackEvent: (...args: unknown[]) => trackEvent(...args) }));
vi.mock("wouter", () => ({
  useLocation: () => ["/holiday-card", vi.fn()],
  Link: ({ href, children, ...props }: React.PropsWithChildren<{ href: string }>) => <a href={href} {...props}>{children}</a>,
}));

describe("scheduled sale banner", () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    vi.setSystemTime(HOLIDAY_SALE.startsAt);
    sessionStorage.clear();
    writeText.mockClear();
    trackEvent.mockClear();
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    sessionStorage.clear();
    vi.useRealTimers();
  });

  it("shows the exact holiday offer, keeps the See plans link and copies only HOLIDAY25", async () => {
    act(() => root.render(<CyberMondayBanner />));
    expect(container.querySelector("strong")?.textContent).toBe("Holiday sale: 25% off your first 3 months of any plan.");
    expect(container.querySelector('[data-testid="button-holiday-copy"]')?.textContent?.trim()).toBe("HOLIDAY25");
    expect(container.querySelector(".opacity-80")?.textContent).toBe("Ends Dec 31.");
    expect(container.textContent).toContain("Use code");
    expect(container.textContent).not.toContain("CYBERMONDAY40");
    expect(container.querySelector("a")?.getAttribute("href")).toBe("/pricing");
    expect(container.querySelector("a")?.textContent).toBe("See plans");
    await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="button-holiday-copy"]')!.click());
    expect(writeText).toHaveBeenCalledExactlyOnceWith("HOLIDAY25");
    expect(trackEvent).toHaveBeenCalledWith("holiday_sale_code_copied", { where: "banner" });
  });

  it("shows the holiday offer even if the visitor dismissed Cyber Monday, including across an open-tab transition", () => {
    vi.setSystemTime(CYBER_MONDAY.endsAt - 1_000);
    act(() => root.render(<CyberMondayBanner />));
    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="Hide this offer"]')!.click());
    expect(container.textContent).toBe("");
    expect(sessionStorage.getItem(CYBER_MONDAY.dismissKey)).toBe("1");
    act(() => vi.advanceTimersByTime(1_000));
    expect(container.textContent).toContain("HOLIDAY25");
    expect(sessionStorage.getItem(HOLIDAY_SALE.dismissKey)).toBeNull();
  });

  it("respects dismissal of the holiday offer and hides it after its deadline", () => {
    sessionStorage.setItem(HOLIDAY_SALE.dismissKey, "1");
    act(() => root.render(<CyberMondayBanner />));
    expect(container.textContent).toBe("");
    sessionStorage.clear();
    act(() => { root.unmount(); root = createRoot(container); });
    vi.setSystemTime(HOLIDAY_SALE.endsAt - 1_000);
    act(() => root.render(<CyberMondayBanner />));
    expect(container.textContent).toContain("HOLIDAY25");
    act(() => vi.advanceTimersByTime(1_000));
    expect(container.textContent).toBe("");
  });
});
