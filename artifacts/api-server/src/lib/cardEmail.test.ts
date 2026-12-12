import { describe, expect, it } from "vitest";
import { buildCardEmailHtml, cardEmailSubject, cardWatchUrl } from "./cardEmail.js";

describe("card email", () => {
  it("builds the watch url from the share token", () => {
    expect(cardWatchUrl("abc123")).toBe("https://aibeatsync.com/v/abc123");
  });

  it("names the sender in the subject", () => {
    expect(cardEmailSubject("Troy")).toBe("Troy sent you a video card");
  });

  it("includes the headline, the watch link and the sender, escaped", () => {
    const html = buildCardEmailHtml({
      senderName: "Troy <script>",
      headline: "Merry Christmas",
      watchUrl: "https://aibeatsync.com/v/abc123",
    });
    expect(html).toContain("Merry Christmas");
    expect(html).toContain("https://aibeatsync.com/v/abc123");
    expect(html).toContain("Troy &lt;script&gt;");
    expect(html).not.toContain("<script>");
  });

  it("shows the sender's note when there is one, and omits it otherwise", () => {
    const withNote = buildCardEmailHtml({
      senderName: "Troy",
      headline: "Happy Birthday",
      note: "Hope it's a great one!",
      watchUrl: "https://aibeatsync.com/v/x",
    });
    expect(withNote).toContain("Hope it&#39;s a great one!");
    const without = buildCardEmailHtml({
      senderName: "Troy",
      headline: "Happy Birthday",
      watchUrl: "https://aibeatsync.com/v/x",
    });
    expect(without).not.toContain("&ldquo;");
  });
});
