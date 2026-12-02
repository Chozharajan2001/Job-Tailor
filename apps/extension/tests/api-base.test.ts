import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { isValidApiBase, normalizeApiBase } from "../src/utils/api-base.js";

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
