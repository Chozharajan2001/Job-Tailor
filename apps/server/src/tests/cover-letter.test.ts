import { describe, it, expect, vi } from "vitest";
import type { IParsedJD } from "../models/Job.model.js";
import type { IProfile } from "../models/Profile.model.js";

// Mock ONLY at the AI provider boundary - generation rules run for real.
vi.mock("../services/ai-provider/provider-manager.js", () => ({
  aiProviderManager: {
    generateStructuredOutput: vi.fn(),
  },
}));

import { aiProviderManager } from "../services/ai-provider/provider-manager.js";
import {
  buildFallbackCoverLetter,
  generateCoverLetter,
} from "../services/cover-letter.service.js";

const mockedGenerate = vi.mocked(aiProviderManager.generateStructuredOutput);

const fixtureJD = {
  summary: "Build our web platform",
  seniorityLevel: "senior",
  focusWeights: { frontend: 40, backend: 50, devops: 10, ai: 0, mobile: 0 },
  requiredSkills: ["TypeScript", "Kubernetes"],
  preferredSkills: ["React"],
  responsibilities: ["Ship features"],
  qualifications: ["B.S. CS"],
  niceToHaves: [],
  tone: "technical",
} as IParsedJD;

const fixtureProfile = {
  summary: "Engineer who ships web platforms.",
  skills: [
    {
      name: "TypeScript",
      category: "frontend",
      yearsOfExperience: 5,
      proficiency: "expert",
      isHighlighted: true,
    },
    {
      name: "React",
      category: "frontend",
      yearsOfExperience: 4,
      proficiency: "advanced",
      isHighlighted: false,
    },
  ],
  experience: [
    {
      role: "Senior Dev",
      company: "Acme Corp",
      startDate: "2020",
      endDate: null,
      location: "Remote",
      isCurrentRole: true,
      bullets: [{ id: "b1", text: "Shipped a platform", tags: [] }],
    },
  ],
  projects: [
    {
      name: "JobTailor",
      description: "Tracker",
      techStack: ["React"],
      tags: [],
      highlights: [],
    },
  ],
} as unknown as IProfile;

const meta = {
  companyName: "Acme Corp",
  jobTitle: "Staff Engineer",
  candidateName: "Test Workflow",
};

describe("cover letter service (#5)", () => {
  it("returns the AI letter when structured output is valid", async () => {
    mockedGenerate.mockResolvedValue({
      letter:
        "Dear Hiring Team at Acme Corp,\n\nI am excited to apply for the Staff Engineer position. My TypeScript experience aligns closely with your needs.\n\nThank you for your consideration.\n\nSincerely,\nTest Workflow",
    } as never);
    const letter = await generateCoverLetter(fixtureProfile, fixtureJD, meta);
    expect(letter).toContain("Staff Engineer");
    expect(letter).toContain("Test Workflow");
    // The prompt must carry the no-fabrication rule and profile evidence only.
    const [, systemPrompt] = mockedGenerate.mock.calls[0] as unknown as [
      string,
      string,
    ];
    expect(systemPrompt).toContain("Do NOT fabricate");
  });

  it("falls back to a profile-only letter when the provider fails", async () => {
    mockedGenerate.mockRejectedValue(new Error("provider down"));
    const letter = await generateCoverLetter(fixtureProfile, fixtureJD, meta);
    expect(letter).toContain("Dear Hiring Team at Acme Corp,");
    expect(letter).toContain("Staff Engineer");
    expect(letter).toContain("TypeScript");
    // Kubernetes is required by the JD but absent from the profile - the
    // fallback must never claim it.
    expect(letter).not.toContain("Kubernetes");
  });

  it("falls back when the AI output is too short to be a letter", async () => {
    mockedGenerate.mockResolvedValue({ letter: "too short" } as never);
    const letter = await generateCoverLetter(fixtureProfile, fixtureJD, meta);
    expect(letter).toContain("Dear Hiring Team at Acme Corp,");
    expect(letter.length).toBeGreaterThan(80);
  });

  it("fallback builder signs with the candidate name and stays truthful", () => {
    const letter = buildFallbackCoverLetter(fixtureProfile, fixtureJD, meta);
    expect(letter).toContain("Senior Dev at Acme Corp");
    expect(letter).toContain("Sincerely,\nTest Workflow");
    expect(letter).not.toContain("Kubernetes");
  });
});
