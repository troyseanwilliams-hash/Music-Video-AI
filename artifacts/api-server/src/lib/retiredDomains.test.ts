import { describe, expect, it } from "vitest";
import { retiredDomainRedirect } from "./retiredDomains.js";

describe("retired domains", () => {
  it("sends AIPodSync and AISync Suite visitors to AIBeatSync", () => {
    expect(retiredDomainRedirect("aipodsync.com", "/")).toBe("https://aibeatsync.com/editor?utm_source=aipodsync&utm_medium=redirect");
    expect(retiredDomainRedirect("www.aisyncsuite.com", "/")).toBe("https://aibeatsync.com/pricing?utm_source=aisyncsuite&utm_medium=redirect");
    expect(retiredDomainRedirect("AIPODSYNC.COM:443", "/pricing")).toBe("https://aibeatsync.com/pricing?utm_source=aipodsync&utm_medium=redirect");
  });

  it("leaves AIBeatSync's own hosts alone", () => {
    expect(retiredDomainRedirect("aibeatsync.com", "/")).toBeNull();
    expect(retiredDomainRedirect("ai-beat-sync.replit.app", "/editor")).toBeNull();
    expect(retiredDomainRedirect(undefined, "/")).toBeNull();
  });
});
