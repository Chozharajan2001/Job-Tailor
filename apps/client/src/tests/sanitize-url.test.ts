import { describe, it, expect } from "vitest";
import { sanitizeUrl } from "../lib/sanitizeUrl";

/**
 * AUD-18: the previous startsWith("/") fallback returned raw strings like
 * "/\t/evil.example" and "/\\evil.example", which browsers normalize to
 * protocol-relative "//evil.example/..." when rendered as an href.
 */
describe("sanitizeUrl (AUD-18)", () => {
  it("rejects protocol-relative bypasses via tab/newline/backslash", () => {
    expect(sanitizeUrl("/\t/evil.example/path")).toBe("#");
    expect(sanitizeUrl("/\n/evil.example/path")).toBe("#");
    expect(sanitizeUrl("/\r/evil.example/path")).toBe("#");
    expect(sanitizeUrl("/\\evil.example/path")).toBe("#");
    expect(sanitizeUrl("\\\\evil.example/path")).toBe("#");
    expect(sanitizeUrl("\\/evil.example/path")).toBe("#");
  });

  it("rejects plain protocol-relative and external-relative host tricks", () => {
    expect(sanitizeUrl("//evil.example/path")).toBe("#");
    expect(sanitizeUrl("///evil.example/path")).toBe("#");
    expect(sanitizeUrl("  //evil.example/path")).toBe("#");
  });

  it("rejects control characters anywhere in the value", () => {
    expect(sanitizeUrl("\t/javascript:alert(1)")).toBe("#");
    expect(sanitizeUrl("https://example.com/\tpath")).toBe("#");
    expect(sanitizeUrl("/tracker\u0000.evil")).toBe("#");
  });

  it("keeps genuine same-origin relative references", () => {
    expect(sanitizeUrl("/tracker")).toBe("/tracker");
    expect(sanitizeUrl("/tracker?tab=applied#top")).toBe(
      "/tracker?tab=applied#top",
    );
    expect(sanitizeUrl("tracker")).toBe("tracker");
  });

  it("keeps absolute http(s) and mailto URLs", () => {
    expect(sanitizeUrl("https://example.com/jobs/1")).toBe(
      "https://example.com/jobs/1",
    );
    expect(sanitizeUrl("http://example.com")).toBe("http://example.com/");
    expect(sanitizeUrl("mailto:hello@example.com")).toBe(
      "mailto:hello@example.com",
    );
  });

  it("rejects dangerous schemes", () => {
    expect(sanitizeUrl("javascript:alert(1)")).toBe("#");
    expect(sanitizeUrl("JaVaScRiPt:alert(1)")).toBe("#");
    expect(sanitizeUrl("data:text/html;base64,PHNjcmlwdD4=")).toBe("#");
    expect(sanitizeUrl("vbscript:msgbox(1)")).toBe("#");
    expect(sanitizeUrl("file:///etc/passwd")).toBe("#");
  });

  it("honours a custom fallback and empty inputs", () => {
    expect(sanitizeUrl("//evil.example", "/home")).toBe("/home");
    expect(sanitizeUrl(undefined)).toBe("#");
    expect(sanitizeUrl(null)).toBe("#");
    expect(sanitizeUrl("")).toBe("#");
    expect(sanitizeUrl("   ")).toBe("#");
  });
});
