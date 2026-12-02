import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { DiscoverSubTabs } from "../components/jobs/DiscoverSubTabs";

describe("DiscoverSubTabs extraction", () => {
  it("renders the three tabs with the active one pressed", () => {
    render(<DiscoverSubTabs globalSubTab="feed" onChange={() => {}} />);
    expect(
      screen.getByRole("tab", { name: /search index/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /curated feed/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(
      screen.getByRole("tab", { name: /quality dashboard/i }),
    ).toHaveAttribute("aria-selected", "false");
  });

  it("notifies on tab change", () => {
    const onChange = vi.fn();
    render(<DiscoverSubTabs globalSubTab="search" onChange={onChange} />);
    fireEvent.click(screen.getByRole("tab", { name: /quality dashboard/i }));
    expect(onChange).toHaveBeenCalledWith("quality");
    fireEvent.click(screen.getByRole("tab", { name: /curated feed/i }));
    expect(onChange).toHaveBeenCalledWith("feed");
  });
});
