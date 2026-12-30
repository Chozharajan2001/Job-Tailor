import { describe, it, expect } from "vitest";
import {
  buildEmailDigestHTML,
  createUnsubscribeToken,
  filterDigestCandidates,
  isDigestDue,
  verifyUnsubscribeToken,
  type DigestJobLike,
} from "../services/email-digest.service.js";

const NOW = new Date("2026-12-30T09:00:00.000Z");
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function job(partial: Partial<DigestJobLike> & { _id: string }): DigestJobLike {
  return { jobTitle: "Engineer", companyName: "Acme", ...partial };
}

describe("email digest due logic (#6)", () => {
  it("never due when disabled or off", () => {
    expect(isDigestDue({ enabled: false, frequency: "daily" }, NOW)).toBe(
      false,
    );
    expect(isDigestDue({ enabled: true, frequency: "off" }, NOW)).toBe(false);
    expect(isDigestDue(undefined, NOW)).toBe(false);
    expect(isDigestDue(null, NOW)).toBe(false);
  });

  it("due immediately when never sent", () => {
    expect(isDigestDue({ enabled: true, frequency: "daily" }, NOW)).toBe(true);
    expect(isDigestDue({ enabled: true, frequency: "weekly" }, NOW)).toBe(true);
  });

  it("daily is due after ~20h but not sooner; weekly after ~6.5 days", () => {
    const lastSent = new Date(NOW.getTime() - 10 * HOUR);
    expect(
      isDigestDue({ enabled: true, frequency: "daily", lastSent }, NOW),
    ).toBe(false);
    expect(
      isDigestDue(
        {
          enabled: true,
          frequency: "daily",
          lastSent: new Date(NOW.getTime() - 21 * HOUR),
        },
        NOW,
      ),
    ).toBe(true);
    expect(
      isDigestDue(
        {
          enabled: true,
          frequency: "weekly",
          lastSent: new Date(NOW.getTime() - 3 * DAY),
        },
        NOW,
      ),
    ).toBe(false);
    expect(
      isDigestDue(
        {
          enabled: true,
          frequency: "weekly",
          lastSent: new Date(NOW.getTime() - 7 * DAY),
        },
        NOW,
      ),
    ).toBe(true);
  });
});

describe("email digest candidate filtering (#6)", () => {
  const jobs = [
    job({ _id: "j1", jobTitle: "Normal Role" }),
    job({ _id: "j2", jobTitle: "Ghosty Role", ghostRisk: 0.8 }),
    job({
      _id: "j3",
      jobTitle: "Cleared Role",
      ghostRisk: 0.9,
      userGhostVerdict: "real",
    }),
    job({ _id: "j4", jobTitle: "Already Sent Role" }),
    job({ _id: "j5", jobTitle: "Boundary Role", ghostRisk: 0.6 }),
  ];

  it("skips seen and high-ghost jobs, keeps verdict-cleared ones, respects limit", () => {
    const sent = new Set(["j4"]);
    const out = filterDigestCandidates(jobs, sent, 10);
    expect(out.map((j) => j._id)).toEqual(["j1", "j3"]);
    expect(filterDigestCandidates(jobs, sent, 1).map((j) => j._id)).toEqual([
      "j1",
    ]);
  });

  it("keeps a 0.59-risk job (below the skip threshold)", () => {
    const out = filterDigestCandidates(
      [job({ _id: "jx", ghostRisk: 0.59 })],
      new Set(),
      5,
    );
    expect(out).toHaveLength(1);
  });
});

describe("email digest HTML + unsubscribe token (#6)", () => {
  it("escapes job fields and includes the unsubscribe link", () => {
    const html = buildEmailDigestHTML(
      [
        job({
          _id: "j1",
          jobTitle: "<script>alert(1)</script>",
          companyName: "A&B <Co>",
        }),
      ],
      "https://api.example.com/api/v1/auth/me/email-digest/unsubscribe?token=tok",
      "https://app.example.com",
    );
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("A&amp;B &lt;Co&gt;");
    expect(html).toContain("unsubscribe?token=tok");
  });

  it("round-trips a valid token and rejects tampered/expired ones", () => {
    const token = createUnsubscribeToken("user-123", NOW);
    expect(verifyUnsubscribeToken(token, NOW)).toBe("user-123");
    const tampered = token.slice(0, -1) + (token.endsWith("a") ? "b" : "a");
    expect(verifyUnsubscribeToken(tampered, NOW)).toBeNull();
    expect(verifyUnsubscribeToken("not-a-token", NOW)).toBeNull();
    expect(
      verifyUnsubscribeToken(token, new Date(NOW.getTime() + 31 * DAY)),
    ).toBeNull();
  });
});
