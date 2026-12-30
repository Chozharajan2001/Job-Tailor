import { describe, expect, it } from "vitest";
import {
  buildEmailDigestUpdatePayload,
  emailDigestPrefsEqual,
  normalizeEmailDigestPreferences,
} from "../utils/emailDigestPrefs";

describe("email digest preferences util (#6)", () => {
  it("defaults to disabled weekly for missing/invalid values", () => {
    expect(normalizeEmailDigestPreferences(undefined)).toEqual({
      enabled: false,
      frequency: "weekly",
    });
    expect(
      normalizeEmailDigestPreferences({ enabled: "yes", frequency: "hourly" }),
    ).toEqual({ enabled: false, frequency: "weekly" });
  });

  it("keeps valid values and lastSent", () => {
    expect(
      normalizeEmailDigestPreferences({
        enabled: true,
        frequency: "daily",
        lastSent: "2026-12-30T09:00:00.000Z",
      }),
    ).toEqual({
      enabled: true,
      frequency: "daily",
      lastSent: "2026-12-30T09:00:00.000Z",
    });
  });

  it("builds the update payload and compares prefs ignoring lastSent", () => {
    expect(
      buildEmailDigestUpdatePayload({ enabled: true, frequency: "off" }),
    ).toEqual({ enabled: true, frequency: "off" });
    expect(
      emailDigestPrefsEqual(
        { enabled: true, frequency: "daily", lastSent: "a" },
        { enabled: true, frequency: "daily", lastSent: "b" },
      ),
    ).toBe(true);
    expect(
      emailDigestPrefsEqual(
        { enabled: true, frequency: "daily" },
        { enabled: false, frequency: "daily" },
      ),
    ).toBe(false);
  });
});
