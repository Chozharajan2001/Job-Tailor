import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ParsabilityBadge } from "../components/ParsabilityBadge";

describe("ParsabilityBadge (#9)", () => {
  it("shows the verify button before the first check", async () => {
    const onCheck = vi.fn();
    render(<ParsabilityBadge onCheck={onCheck} />);
    expect(screen.getByText(/not checked yet/i)).toBeInTheDocument();
    await fireEvent.click(
      screen.getByRole("button", { name: /verify parsable/i }),
    );
    expect(onCheck).toHaveBeenCalledTimes(1);
  });

  it("shows the verified state with surviving-skill counts", () => {
    render(
      <ParsabilityBadge
        parsability={{
          verified: true,
          checkedAt: "2026-12-30T00:00:00.000Z",
          skillsFound: 8,
          skillsTotal: 8,
          issues: [],
        }}
      />,
    );
    expect(screen.getByText(/verified parsable/i)).toBeInTheDocument();
    expect(screen.getByText(/8\/8/)).toBeInTheDocument();
  });

  it("lists the specific issues when unverified", () => {
    render(
      <ParsabilityBadge
        parsability={{
          verified: false,
          checkedAt: "2026-12-30T00:00:00.000Z",
          skillsFound: 7,
          skillsTotal: 8,
          issues: ['Skill "TypeScript" not found in extracted PDF text.'],
        }}
      />,
    );
    expect(
      screen.getByText(/parsability issues found \(1\)/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/TypeScript/)).toBeInTheDocument();
  });

  it("compact mode renders only the header pill, and nothing before first check", () => {
    const { container, rerender } = render(<ParsabilityBadge compact />);
    expect(container).toBeEmptyDOMElement();
    rerender(
      <ParsabilityBadge
        compact
        parsability={{
          verified: true,
          checkedAt: "2026-12-30T00:00:00.000Z",
          issues: [],
        }}
      />,
    );
    expect(screen.getByText(/parsable/i)).toBeInTheDocument();
  });
});
