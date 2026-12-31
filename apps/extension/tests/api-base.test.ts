import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import {
  apiBaseOrigin,
  hasApiBaseOriginChanged,
  isValidApiBase,
  normalizeApiBase,
} from "../src/utils/api-base.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const readSrc = (rel: string) =>
  fs.readFileSync(path.join(here, "..", "src", rel), "utf8");

describe("M11 apiBase validation", () => {
  it("accepts https anywhere", () => {
    expect(isValidApiBase("https://api.example.com/api/v1")).toBe(true);
    expect(isValidApiBase("https://jobtailor.onrender.com/api/v1/")).toBe(true);
  });

  it("accepts http only on loopback (dev)", () => {
    expect(isValidApiBase("http://localhost:5000/api/v1")).toBe(true);
    expect(isValidApiBase("http://127.0.0.1:5000/api/v1")).toBe(true);
    expect(isValidApiBase("http://[::1]:5000/api/v1")).toBe(true);
  });

  it("rejects http on non-loopback and non-http schemes", () => {
    expect(isValidApiBase("http://evil.com/api/v1")).toBe(false);
    expect(isValidApiBase("http://192.168.1.10:5000/api/v1")).toBe(false);
    expect(isValidApiBase("ftp://example.com/x")).toBe(false);
    expect(isValidApiBase("file:///etc/passwd")).toBe(false);
    expect(isValidApiBase("")).toBe(false);
    expect(isValidApiBase("not a url")).toBe(false);
  });

  it("accepts root and path-prefix bases (AUD-45)", () => {
    expect(isValidApiBase("https://jobtailor.onrender.com")).toBe(true);
    expect(isValidApiBase("https://jobtailor.onrender.com/")).toBe(true);
    expect(isValidApiBase("http://localhost:5000")).toBe(true);
    expect(isValidApiBase("https://api.example.com/api/v1/")).toBe(true);
  });

  it("rejects embedded credentials, even on loopback (AUD-45)", () => {
    expect(isValidApiBase("https://user:pass@api.example.com/api/v1")).toBe(
      false,
    );
    expect(isValidApiBase("https://user@api.example.com")).toBe(false);
    expect(isValidApiBase("http://user:pass@localhost:5000/api/v1")).toBe(
      false,
    );
    expect(isValidApiBase("https://api.example.com@evil.example/api/v1")).toBe(
      false,
    );
  });

  it("rejects query/fragment smuggling (AUD-45)", () => {
    expect(isValidApiBase("https://api.example.com/api/v1?next=/evil")).toBe(
      false,
    );
    expect(isValidApiBase("https://api.example.com/api/v1#frag")).toBe(false);
  });

  it("rejects traversal, encoded traversal, backslash and empty segments (AUD-45)", () => {
    expect(isValidApiBase("https://api.example.com/api/../evil")).toBe(false);
    expect(isValidApiBase("https://api.example.com/%2e%2e/evil")).toBe(false);
    expect(isValidApiBase("https://api.example.com/api/%2E%2E/evil")).toBe(
      false,
    );
    expect(isValidApiBase("https://api.example.com/api%2fevil")).toBe(false);
    expect(isValidApiBase("https://api.example.com//api/v1")).toBe(false);
    expect(isValidApiBase("https://api.example.com/api//v1")).toBe(false);
    expect(isValidApiBase("https://good.example\\@evil.example/api/v1")).toBe(
      false,
    );
    expect(isValidApiBase("https://api.example.com/api\\v1")).toBe(false);
  });

  it("detects origin changes for the confirmation gate (AUD-45)", () => {
    expect(apiBaseOrigin("https://api.example.com/api/v1")).toBe(
      "https://api.example.com",
    );
    expect(apiBaseOrigin("not a url")).toBeNull();
    // Same origin, different path: no confirmation needed.
    expect(
      hasApiBaseOriginChanged(
        "https://a.example/api/v1",
        "https://a.example/api/v2",
      ),
    ).toBe(false);
    expect(
      hasApiBaseOriginChanged(
        "http://localhost:5000/api/v1",
        "http://localhost:5000",
      ),
    ).toBe(false);
    // New origin (host, port or scheme): confirm. First setup counts.
    expect(hasApiBaseOriginChanged("", "https://a.example")).toBe(true);
    expect(
      hasApiBaseOriginChanged("https://a.example", "https://b.example"),
    ).toBe(true);
    expect(
      hasApiBaseOriginChanged("https://a.example:8443", "https://a.example"),
    ).toBe(true);
    expect(
      hasApiBaseOriginChanged(
        "http://localhost:5000",
        "https://localhost:5000",
      ),
    ).toBe(true);
    // Clearing the base is not a change to a new origin.
    expect(hasApiBaseOriginChanged("https://a.example", "")).toBe(false);
    expect(hasApiBaseOriginChanged("https://a.example", "not a url")).toBe(
      false,
    );
  });

  it("confirms an origin change on options save and test-connection (AUD-45)", () => {
    const options = readSrc("options/options.ts");
    expect(options).toMatch(/hasApiBaseOriginChanged/);
    expect(options).toMatch(/window\.confirm\(/);
    // Both the save handler and the probe (which sends x-api-key to the
    // entered origin pre-save) must pass through the confirmation gate.
    const gateUses = options.match(/confirmOriginChange\(/g) ?? [];
    expect(gateUses.length).toBeGreaterThanOrEqual(3);
  });

  it("normalizes trailing slashes", () => {
    expect(normalizeApiBase("https://a.example/v1///")).toBe(
      "https://a.example/v1",
    );
  });

  it("stores the API key in local storage, never sync", () => {
    const bg = readSrc("background/index.ts");
    const options = readSrc("options/options.ts");
    // Key material must live in chrome.storage.local (device-only).
    expect(bg).toMatch(/storage\.local\s*\.\s*get\([\s\S]*apiKey/);
    expect(options).toMatch(/storage\.local\s*\.\s*set\([\s\S]*apiKey/);
    // No sync WRITE of the raw key may remain (toggles still sync — only
    // key material moved; reads are allowed as a migration fallback).
    expect(bg).not.toMatch(/storage\.sync\.set/);
    expect(options).not.toMatch(
      /storage\.sync\.set\(\s*\{\s*apiBase[\s\S]{0,120}apiKey/,
    );
  });
});
