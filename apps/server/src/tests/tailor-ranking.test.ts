import { describe, it, expect } from "vitest";
import type { IParsedJD } from "../models/Job.model.js";
import type { IProfile } from "../models/Profile.model.js";
import {
  rankBulletsForJD,
  rankSkillsForJD,
  scoreSkillForJD,
} from "../services/tailor-ranking.js";

function skill(
  partial: Partial<IProfile["skills"][number]> & { name: string },
): IProfile["skills"][number] {
  return {
    category: "frontend",
    yearsOfExperience: 3,
    proficiency: "advanced",
    isHighlighted: false,
    ...partial,
  } as IProfile["skills"][number];
}

function jd(partial: Partial<IParsedJD> = {}): IParsedJD {
  return {
    summary: "Build web apps",
    seniorityLevel: "senior",
    focusWeights: { frontend: 80, backend: 10, devops: 0, ai: 0, mobile: 10 },
    requiredSkills: ["React"],
    preferredSkills: ["TypeScript"],
    responsibilities: ["Build accessible dashboards"],
    qualifications: ["Strong CSS"],
    niceToHaves: [],
    tone: "technical",
    ...partial,
  } as IParsedJD;
}

describe("skill ranking for JD (#8)", () => {
  it("ranks required-synonym matches above preferred and above highlighted-irrelevant", () => {
    const skills = [
      skill({
        name: "Photography",
        category: "other",
        yearsOfExperience: 1,
        proficiency: "beginner",
        isHighlighted: true,
      }),
      skill({ name: "TypeScript", yearsOfExperience: 2 }),
      skill({ name: "React.js", yearsOfExperience: 5, proficiency: "expert" }),
    ];
    const ranked = rankSkillsForJD(skills, jd());
    expect(ranked.map((s) => s.name)).toEqual([
      "React.js",
      "TypeScript",
      "Photography",
    ]);
  });

  it("grades exact matches above synonym matches", () => {
    const skills = [
      skill({
        name: "React.js",
        yearsOfExperience: 5,
        proficiency: "intermediate",
      }),
      skill({
        name: "React",
        yearsOfExperience: 5,
        proficiency: "intermediate",
      }),
    ];
    const ranked = rankSkillsForJD(skills, jd());
    expect(ranked.map((s) => s.name)).toEqual(["React", "React.js"]);
    expect(scoreSkillForJD(skills[1], jd())).toBeGreaterThan(
      scoreSkillForJD(skills[0], jd()),
    );
  });

  it("uses seniority fit as a tie-break between equally-matched skills", () => {
    const seniorJd = jd({
      requiredSkills: ["TypeScript"],
      preferredSkills: [],
      focusWeights: { frontend: 0, backend: 50, devops: 0, ai: 0, mobile: 0 },
    });
    const skills = [
      skill({
        name: "TypeScript",
        category: "other",
        yearsOfExperience: 2,
        proficiency: "advanced",
      }),
      skill({
        name: "TypeScript",
        category: "other",
        yearsOfExperience: 6,
        proficiency: "advanced",
      }),
    ];
    const ranked = rankSkillsForJD(skills, seniorJd);
    expect(ranked.map((s) => s.yearsOfExperience)).toEqual([6, 2]);
  });

  it("does not mutate the input skills array", () => {
    const skills = [
      skill({ name: "Photography", category: "other", isHighlighted: true }),
      skill({ name: "React", yearsOfExperience: 5, proficiency: "expert" }),
    ];
    const snapshot = JSON.stringify(skills);
    const ranked = rankSkillsForJD(skills, jd());
    expect(ranked.map((s) => s.name)).toEqual(["React", "Photography"]);
    expect(JSON.stringify(skills)).toBe(snapshot);
  });
});

describe("bullet ranking for JD (#8)", () => {
  const experience = [
    {
      role: "Senior Dev",
      company: "Acme",
      startDate: "2020",
      endDate: null,
      location: "Remote",
      isCurrentRole: true,
      bullets: [
        {
          id: "b1",
          text: "Attended team meetings and wrote documentation",
          tags: ["frontend"],
        },
        {
          id: "b2",
          text: "Built React dashboards with TypeScript and accessible CSS",
          tags: [],
        },
        {
          id: "b3",
          text: "Led a backend migration project",
          tags: ["backend"],
        },
      ],
    },
  ] as unknown as IProfile["experience"];

  it("ranks semantically-relevant bullets above tag-only bullets", () => {
    const ranked = rankBulletsForJD(experience, jd(), 4);
    expect(ranked[0].bullets.map((b) => b.id)).toEqual(["b2", "b1", "b3"]);
  });

  it("gives secondary focus tags partial credit over no tag", () => {
    const exp = [
      {
        role: "Dev",
        company: "Acme",
        startDate: "2021",
        endDate: null,
        location: "",
        isCurrentRole: true,
        bullets: [
          { id: "none", text: "Did the work", tags: [] },
          { id: "backend", text: "Did the work", tags: ["backend"] },
          { id: "frontend", text: "Did the work", tags: ["frontend"] },
        ],
      },
    ] as unknown as IProfile["experience"];
    const ranked = rankBulletsForJD(exp, jd(), 4);
    expect(ranked[0].bullets.map((b) => b.id)).toEqual([
      "frontend",
      "backend",
      "none",
    ]);
  });

  it("respects the per-role cap and does not mutate the input experience", () => {
    const snapshot = JSON.stringify(experience);
    const ranked = rankBulletsForJD(experience, jd(), 2);
    expect(ranked[0].bullets).toHaveLength(2);
    expect(JSON.stringify(experience)).toBe(snapshot);
    expect(ranked[0]).not.toBe(experience[0]);
  });
});
