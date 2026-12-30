import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { TailorReviewPanel } from "../components/tailor/TailorReviewPanel";
import type { ReviewProfile, ReviewResume } from "../pages/tailor/review";
import { api } from "../services/api";

vi.mock("../services/api", () => ({
  api: { post: vi.fn() },
}));

const mockedPost = vi.mocked(api.post);

const profile: ReviewProfile = {
  summary: "Generalist engineer.",
  skills: [{ name: "TS", category: "frontend" }],
  experience: [
    {
      role: "Engineer",
      company: "Acme",
      bullets: [
        { id: "b1", text: "Wrote documentation" },
        { id: "b2", text: "Built dashboards" },
      ],
    },
  ],
  projects: [{ name: "Alpha" }],
};

const resume: ReviewResume & {
  atsScore?: {
    overallScore?: number;
    breakdown?: {
      missingSkills?: Array<{ skill: string; required: boolean }>;
      weakSkills?: Array<{ skill: string }>;
    };
  };
} = {
  tailoredSummary: "TypeScript-focused engineer.",
  skills: [{ name: "TS", category: "frontend" }],
  experience: [
    {
      role: "Engineer",
      company: "Acme",
      bullets: [{ id: "b2", text: "Built dashboards" }],
    },
  ],
  projects: [],
  atsScore: {
    overallScore: 70,
    breakdown: {
      missingSkills: [{ skill: "TypeScript", required: true }],
      weakSkills: [],
    },
  },
};

describe("TailorReviewPanel (#18)", () => {
  it("shows diff lines, the evidence-based fix, and projects the score", async () => {
    mockedPost.mockResolvedValue({
      data: { projected: { overallScore: 81 } },
    } as never);
    render(
      <TailorReviewPanel
        profile={profile}
        resume={resume}
        jobId="job-1"
        onSave={vi.fn()}
      />,
    );

    expect(screen.getByText(/Summary rewritten|Summary/)).toBeInTheDocument();
    expect(screen.getAllByText(/Removed by tailor/).length).toBeGreaterThan(0);
    // TS evidences the missing TypeScript skill -> emphasis fix offered.
    expect(screen.getByText(/Move "TS" to the top/)).toBeInTheDocument();

    await fireEvent.click(
      screen.getByRole("button", { name: "Projected score" }),
    );
    expect(await screen.findByText(/Projected: 81\/100/)).toBeInTheDocument();
    expect(mockedPost).toHaveBeenCalledWith(
      "/resumes/projected-score",
      expect.objectContaining({ jobId: "job-1" }),
    );
  });

  it("dismissing the summary rewrite saves the master summary", async () => {
    const onSave = vi.fn();
    render(
      <TailorReviewPanel
        profile={profile}
        resume={resume}
        jobId="job-1"
        onSave={onSave}
      />,
    );

    await fireEvent.click(
      screen.getByRole("button", { name: /Dismiss edit: Summary rewritten/ }),
    );
    await fireEvent.click(
      screen.getByRole("button", { name: "Save reviewed version" }),
    );

    expect(onSave).toHaveBeenCalledTimes(1);
    const patch = onSave.mock.calls[0]![0] as { tailoredSummary: string };
    expect(patch.tailoredSummary).toBe(profile.summary);
  });
});
