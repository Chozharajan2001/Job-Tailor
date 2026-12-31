import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  CardSkeleton,
  InlineLoading,
  ListSkeleton,
  PageSkeleton,
  SkeletonBlock,
  Spinner,
} from "../components/ui/Loading";

describe("shared loading states (#12 standardization)", () => {
  it("Spinner exposes a status role with its label", () => {
    render(<Spinner label="Saving profile" />);
    expect(
      screen.getByRole("status", { name: /saving profile/i }),
    ).toBeInTheDocument();
  });

  it("SkeletonBlock renders a single pulse block", () => {
    const { container } = render(<SkeletonBlock className="h-16" />);
    const block = container.firstElementChild as HTMLElement;
    expect(block.className).toContain("animate-pulse");
    expect(block.className).toContain("h-16");
    expect(block.getAttribute("aria-hidden")).toBe("true");
  });

  it("PageSkeleton renders header + the requested number of cards", () => {
    const { container } = render(<PageSkeleton cardCount={3} />);
    expect(screen.getByLabelText(/loading page/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/loading page/i)).toHaveAttribute(
      "aria-busy",
      "true",
    );
    // pulse blocks: 1 header + 3 cards
    expect(container.querySelectorAll(".animate-pulse")).toHaveLength(4);
  });

  it("ListSkeleton renders the requested rows under its label", () => {
    const { container } = render(
      <ListSkeleton rows={4} label="Loading jobs" rowClassName="h-28" />,
    );
    expect(screen.getByLabelText(/loading jobs/i)).toBeInTheDocument();
    expect(container.querySelectorAll(".animate-pulse")).toHaveLength(4);
  });

  it("CardSkeleton renders a titled card placeholder", () => {
    const { container } = render(<CardSkeleton />);
    expect(container.querySelectorAll(".animate-pulse")).toHaveLength(2);
  });

  it("InlineLoading pairs the spinner with its label text", () => {
    render(<InlineLoading label="Loading analytics metrics..." />);
    expect(screen.getByText(/loading analytics metrics/i)).toBeInTheDocument();
    expect(screen.getByRole("status")).toBeInTheDocument();
  });
});
