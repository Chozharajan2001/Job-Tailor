export type EmailDigestFrequency = "daily" | "weekly" | "off";

export interface EmailDigestPreferences {
  enabled: boolean;
  frequency: EmailDigestFrequency;
  lastSent?: string;
}

export const DEFAULT_EMAIL_DIGEST_PREFERENCES: EmailDigestPreferences = {
  enabled: false,
  frequency: "weekly",
};

export const EMAIL_DIGEST_FREQUENCY_OPTIONS: Array<{
  value: EmailDigestFrequency;
  label: string;
}> = [
  { value: "daily", label: "Daily (09:00)" },
  { value: "weekly", label: "Weekly (Mondays 09:00)" },
  { value: "off", label: "Off" },
];

const FREQUENCIES: readonly EmailDigestFrequency[] = ["daily", "weekly", "off"];

export function normalizeEmailDigestPreferences(
  value: unknown,
): EmailDigestPreferences {
  if (!value || typeof value !== "object") {
    return { ...DEFAULT_EMAIL_DIGEST_PREFERENCES };
  }
  const v = value as Record<string, unknown>;
  const frequency = FREQUENCIES.includes(v.frequency as EmailDigestFrequency)
    ? (v.frequency as EmailDigestFrequency)
    : DEFAULT_EMAIL_DIGEST_PREFERENCES.frequency;
  return {
    enabled: v.enabled === true,
    frequency,
    ...(typeof v.lastSent === "string" ? { lastSent: v.lastSent } : {}),
  };
}

export function buildEmailDigestUpdatePayload(prefs: {
  enabled: boolean;
  frequency: EmailDigestFrequency;
}): { enabled: boolean; frequency: EmailDigestFrequency } {
  return { enabled: prefs.enabled, frequency: prefs.frequency };
}

export function emailDigestPrefsEqual(
  a: EmailDigestPreferences,
  b: EmailDigestPreferences,
): boolean {
  return a.enabled === b.enabled && a.frequency === b.frequency;
}
