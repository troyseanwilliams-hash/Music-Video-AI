// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import SunoLanding from "./suno-landing";
import { getAuthIntent } from "@/lib/authIntent";

const navigate = vi.fn();
let authenticated = true;
vi.mock("wouter", () => ({
  useLocation: () => ["/suno", navigate],
  Link: ({ children, ...props }: React.PropsWithChildren<{ href: string }>) => <a {...props}>{children}</a>,
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ isAuthenticated: authenticated }) }));
vi.mock("@/components/AuroraBackground", () => ({ AuroraBackground: () => null }));
vi.mock("framer-motion", () => ({
  motion: { div: ({ children, ...props }: React.PropsWithChildren<Record<string, unknown>>) =>
    <div className={props.className as string}>{children}</div> },
}));

let container: HTMLDivElement;
let root: Root;

function click() {
  act(() => container.querySelector<HTMLButtonElement>('[data-testid="button-suno-landing-go"]')!.click());
}

describe("Suno landing uploaded-audio entry", () => {
  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    navigate.mockReset();
    authenticated = true;
    localStorage.clear();
    window.history.replaceState({}, "", "/suno");
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(<SunoLanding />));
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("guides signed-in users to upload downloaded audio without accepting or stashing links", () => {
    expect(container.querySelector('[data-testid="input-suno-landing-url"]')).toBeNull();
    expect(container.querySelector("input, textarea")).toBeNull();
    expect(container.textContent).toContain("Download your Suno song");
    expect(container.textContent).toContain("MP3, M4A and WAV all work.");
    expect(container.querySelector('[data-testid="button-suno-landing-go"]')!.textContent)
      .toContain("Upload my Suno song");
    expect(navigate).not.toHaveBeenCalled();
    expect(localStorage.getItem("pendingSunoUrl")).toBeNull();
    expect(container.querySelector(".text-destructive")).toBeNull();
    click();
    expect(localStorage.getItem("pendingSunoUrl")).toBeNull();
    expect(navigate).toHaveBeenCalledExactlyOnceWith("/generate");
  });

  it("sends signed-out users through registration back to Generate, without importing a URL", () => {
    authenticated = false;
    window.history.replaceState({}, "", "/suno?suno=https%3A%2F%2Fsuno.com.evil.example%2Fs%2Fabc");
    act(() => root.render(<SunoLanding />));
    expect(container.querySelector('[data-testid="input-suno-landing-url"]')).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
    click();
    expect(navigate).toHaveBeenCalledExactlyOnceWith("/register");
    const destination = new URL(navigate.mock.calls[0][0] as string, window.location.origin);
    expect(destination.pathname).toBe("/register");
    expect(getAuthIntent(navigate.mock.calls[0][0] as string).returnTo).toBe("/generate");
    expect(destination.searchParams.has("suno")).toBe(false);
    expect(localStorage.getItem("pendingSunoUrl")).toBeNull();
  });
});