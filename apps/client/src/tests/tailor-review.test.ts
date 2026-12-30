import { describe, it, expect } from "vitest";
import {
  applyFix,
  applyReviewDecisions,
  buildReviewDiff,
  suggestFixes,
  type ReviewProfile,
  type ReviewResume,
} from "../pages/tailor/review";

/**
 * Review resolver/diff golden properties (#18): dismiss-all must
 * reproduce the master sections exactly; accept-all must reproduce
 * the tailored sections. Fixes come only from profile evidence.
 */

const profile: ReviewProfile = {
  summary: "Generalist engineer.",
  skills: [
    { name: "React", category: "frontend" },
    { name: "TypeScript", category: "frontend" },
    { name: "CSS", category: "frontend" },
  ],
  experience: [
    {
      role: "Engineer",
      company: "Acme",
      bullets: [
        { id: "b1", text: "Wrote documentation" },
        { id: "b2", text: "Built React dashboards" },
        { id: "b3", text: "Led a migration" },
      ],
    },
  ],
  projects: [{ name: "Alpha" }, { name: "Beta" }],
};

const resume: ReviewResume = {
  tailoredSummary: "React-focused engineer who shipped dashboards.",
  skills: [
    { name: "CSS", category: "frontend" },
    { name: "React", category: "frontend" },
    { name: "TypeScript", category: "frontend" },
  ],
  experience: [
    {
      role: "Engineer",
      company: "Acme",
      bullets: [
        { id: "b2", text: "Built React dashboards" },
        { id: "b1", text: "Wrote documentation" },
      ],
    },
  ],
  projects: [{ name: "Beta" }],
};

describe("buildReviewDiff (#18)", () => {
  it("classifies summary, skill moves, bullet moves/removals, project removals", () => {
    const diff = buildReviewDiff(profile, resume);
    expect(diff.summary.kind).toBe("reworded");

    const css = diff.skills.find((l) => l.label === "CSS");
    expect(css?.kind).toBe("moved");

    const b3 = diff.experience.find((l) => l.id === "bullet:0:b3");
    expect(b3?.kind).toBe("removed");
    const b2 = diff.experience.find((l) => l.id === "bullet:0:b2");
    expect(b2?.kind).toBe("moved");

    const alpha = diff.projects.find((l) => l.label === "Alpha");
    expect(alpha?.kind).toBe("removed");
  });
});

describe("applyReviewDecisions (#18)", () => {
  it("dismiss-all reproduces the master sections exactly", () => {
    const diff = buildReviewDiff(profile, resume);
    const decisions: Record<string, boolean> = {};
    for (const line of [
      diff.summary,
      ...diff.skills,
      ...diff.experience,
      ...diff.projects,
    ]) {
      decisions[line.id] = false;
    }
    const resolved = applyReviewDecisions(profile, resume, decisions);
    expect(resolved.summary).toBe(profile.summary);
    expect(resolved.skills.map((s) => s.name)).toEqual(
      profile.skills?.map((s) => s.name),
    );
    expect(resolved.experience[0]?.bullets?.map((b) => b.id)).toEqual([
      "b1",
      "b2",
      "b3",
    ]);
    expect(resolved.projects.map((p) => p.name)).toEqual(["Alpha", "Beta"]);
  });

  it("accept-all (no decisions) reproduces the tailored sections", () => {
    const resolved = applyReviewDecisions(profile, resume, {});
    expect(resolved.summary).toBe(resume.tailoredSummary);
    expect(resolved.skills.map((s) => s.name)).toEqual([
      "CSS",
      "React",
      "TypeScript",
    ]);
    expect(resolved.experience[0]?.bullets?.map((b) => b.id)).toEqual([
      "b2",
      "b1",
    ]);
    expect(resolved.projects.map((p) => p.name)).toEqual(["Beta"]);
  });

  it("dismissing one removal restores that bullet at its master index", () => {
    const resolved = applyReviewDecisions(profile, resume, {
      "bullet:0:b3": false,
    });
    expect(resolved.experience[0]?.bullets?.map((b) => b.id)).toEqual([
      "b2",
      "b1",
      "b3",
    ]);
  });

  it("dismissing a skill move re-pins it to its master position", () => {
    const resolved = applyReviewDecisions(profile, resume, {
      "skill:frontend:CSS": false,
    });
    expect(resolved.skills.map((s) => s.name)).toEqual([
      "React",
      "TypeScript",
      "CSS",
    ]);
  });
});

describe("suggestFixes + applyFix (#18)", () => {
  it("offers emphasize-skill when a synonym skill evidences the gap", () => {
    const p: ReviewProfile = {
      skills: [{ name: "TS", category: "frontend" }],
      experience: [],
      projects: [],
    };
    const fixes = suggestFixes(
      { missingSkills: [{ skill: "TypeScript", required: true }] },
      p,
    );
    expect(fixes).toHaveLength(1);
    expect(fixes[0]).toMatchObject({
      kind: "emphasize-skill",
      skillName: "TS",
    });
  });

  it("offers emphasize-bullet when a bullet evidences the gap", () => {
    const p: ReviewProfile = {
      skills: [],
      experience: [
        {
          bullets: [
            { id: "x1", text: "Built UIs in React.js" },
            { id: "x2", text: "Wrote docs" },
          ],
        },
      ],
      projects: [],
    };
    const fixes = suggestFixes(
      { missingSkills: [{ skill: "React", required: true }] },
      p,
    );
    expect(fixes[0]).toMatchObject({
      kind: "emphasize-bullet",
      roleIndex: 0,
      bulletId: "x1",
    });

    const sections = applyReviewDecisions(p, {}, {});
    const fixed = applyFix(
      { ...sections, experience: p.experience ?? [] },
      fixes[0]!,
    );
    expect(fixed.experience[0]?.bullets?.[0]?.id).toBe("x1");
  });

  it("offers nothing fabricated when there is no profile evidence", () => {
    const fixes = suggestFixes(
      { missingSkills: [{ skill: "GraphQL", required: true }] },
      profile,
    );
    expect(fixes).toHaveLength(1);
    expect(fixes[0]?.kind).toBe("no-evidence");
  });
});
