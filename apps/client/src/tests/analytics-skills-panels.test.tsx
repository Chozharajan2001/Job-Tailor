import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  TopSkillsPanel,
  SkillGapsPanel,
} from "../components/analytics/SkillsPanels";

describe("SkillsPanels extraction (AWKWARD #6)", () => {
  it("renders top skills with match-count tooltips", () => {
    render(
      <TopSkillsPanel
        skills={[
          { skill: "React", count: 12 },
          { skill: "TypeScript", count: 8 },
        ]}
      />,
    );
    expect(screen.getByText("React")).toBeInTheDocument();
    expect(screen.getByTitle(/12 matches.*top strength/i)).toBeInTheDocument();
  });

  it("renders skill gaps with JD-count tooltips", () => {
    render(<SkillGapsPanel gaps={[{ skill: "Kubernetes", count: 5 }]} />);
    expect(screen.getByText("Kubernetes")).toBeInTheDocument();
    expect(screen.getByTitle(/5 JDs.*learning priority/i)).toBeInTheDocument();
  });

  it("shows empty states with guidance, not blank cards", () => {
    const { rerender } = render(<TopSkillsPanel skills={[]} />);
    expect(
      screen.getByText(/generate resumes to see skill matching/i),
    ).toBeInTheDocument();
    rerender(<SkillGapsPanel gaps={[]} />);
    expect(
      screen.getByText(/your profile covers most JDs/i),
    ).toBeInTheDocument();
  });
});
