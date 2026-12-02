// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HolidayCard from "./holiday-card";

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: null, isAuthenticated: false, isLoading: false }),
}));
vi.mock("@/hooks/useSEO", () => ({ useSEO: vi.fn() }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));
vi.mock("@/lib/metaPixel", () => ({ metaStartCreation: vi.fn() }));
vi.mock("wouter", () => ({
  useLocation: () => ["/holiday-card", vi.fn()],
  Link: ({ children, href }: React.PropsWithChildren<{ href: string }>) => <a href={href}>{children}</a>,
}));
vi.mock("@/components/cards/CardExample", () => ({
  CardExampleVideo: () => <div data-testid="example-video">18s example</div>,
  CardHowItWorks: () => <div>How it works</div>,
}));
vi.mock("@/components/cards/OwnVoice", () => ({
  OwnVoice: () => null,
  takeReady: () => false,
}));

describe("holiday-card mobile-first entry and ready-made voice", () => {
  let root: Root;
  let container: HTMLDivElement;
  const click = (testId: string) => act(() => {
    const button = container.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`);
    expect(button).not.toBeNull();
    button!.click();
  });
  beforeEach(async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    window.history.replaceState({}, "", "/holiday-card");
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    vi.stubGlobal("fetch", vi.fn(async (url: string) => ({
      ok: true,
      json: async () => url.includes("/holiday/status")
        ? { paid: false, made: 0, firstFree: true, cardCredits: 0, nextCardCredits: 10, creditsRemaining: 150, signedIn: false, themes: [] }
        : url.includes("/narrations/voices")
          ? { voices: Array.from({ length: 38 }, (_, i) => ({ id: `voice-${i}`, label: `Voice ${i}`, previewPath: "/preview.mp3" })), defaultVoiceId: "voice-0" }
          : {},
    })));
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root.render(<HolidayCard />));
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("puts Theme directly after the compact introduction, before examples, costs and Preview", () => {
    expect(container.querySelector('[data-testid="text-holiday-visitor"]')?.textContent)
      .toContain("Your first card is free — your 150 welcome credits cover it.");
    const theme = Array.from(container.querySelectorAll("h2")).find((h) => h.textContent === "1. Theme")!;
    const followsTheme = (element: Element | null) => {
      expect(element).not.toBeNull();
      expect(theme.compareDocumentPosition(element!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    };
    followsTheme(container.querySelector('[data-testid="example-video"]'));
    followsTheme(container.querySelector('[data-testid="card-cost-table"]'));
    followsTheme(container.querySelector("#holiday-preview"));
    expect(container.querySelector('[data-testid="link-holiday-preview"]')?.getAttribute("href")).toBe("#holiday-preview");
  });

  it("starts with one free recorded voice and collapses paid alternatives when a new greeting is picked", () => {
    click("button-greeting-group-sentimental");
    click("button-greeting-line-14");
    let choices = container.querySelector<HTMLDetailsElement>('[data-testid="details-preset-alternatives"]')!;
    expect(choices.open).toBe(false);
    expect(choices.querySelector("summary")?.textContent).toBe("Change voice (uses credits)");
    expect(container.querySelector('[data-testid="holiday-preset-voice"]')?.textContent).toContain("Free");
    expect(container.querySelector('[data-testid="button-preset-preview"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="select-holiday-voice"]')).toBeNull();
    click("button-preset-custom");
    const voiceList = container.querySelector('[data-testid="select-holiday-voice"]')!;
    expect(voiceList.querySelectorAll("option")).toHaveLength(38);
    expect(voiceList.closest("details")).toBe(choices);
    click("button-greeting-line-16");
    choices = container.querySelector<HTMLDetailsElement>('[data-testid="details-preset-alternatives"]')!;
    expect(choices.open).toBe(false);
    expect(container.querySelector('[data-testid="select-holiday-voice"]')).toBeNull();
    expect(container.querySelector('[data-testid="holiday-preset-voice"]')?.textContent).toContain("Free");
  });

  it("shows the requested greeting groups and free first-card example while retaining paid extras", () => {
    expect(["funny", "sentimental", "cheeky"].map((id) => container.querySelector(`[data-testid="button-greeting-group-${id}"]`)?.textContent))
      .toEqual(["Funny", "Sentimental", "Cheeky"]);
    const rows = Array.from(container.querySelectorAll('[data-testid="card-cost-table"] tr'));
    const readyMade = rows.find((r) => r.textContent?.includes("3 of your photos + ready-made voiced message"))!;
    expect(Array.from(readyMade.querySelectorAll("td"), (cell) => cell.textContent)).toEqual([
      "3 of your photos + ready-made voiced message", "Free", "10", "Free",
    ]);
    expect(rows.find((r) => r.textContent?.includes("The card itself"))?.querySelector("td:last-child")?.textContent).toBe("Free");
    expect(rows.find((r) => r.textContent?.includes("AI voice reads"))?.querySelector("td:last-child")?.textContent).toBe("11");
    expect(rows.find((r) => r.textContent?.includes("Your own recorded voice"))?.querySelector("td:last-child")?.textContent).toBe("5");
    expect(rows.find((r) => r.textContent?.includes("AI-made photos"))?.querySelector("td:last-child")?.textContent).toBe("7 each");
  });
});
