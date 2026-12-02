import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { WorkspaceTabs } from "../components/jobs/WorkspaceTabs";

describe("WorkspaceTabs extraction", () => {
  it("renders both workspaces with the active one pressed", () => {
    render(
      <WorkspaceTabs
        activeTab="tracker"
        trackerCount={7}
        onChange={() => {}}
      />,
    );
    expect(
      screen.getByRole("tab", { name: /my tracker \(7\)/i }),
    ).toHaveAttribute("aria-selected", "true");
    expect(
      screen.getByRole("tab", { name: /global job search/i }),
    ).toHaveAttribute("aria-selected", "false");
  });

  it("notifies on tab switch", () => {
    const onChange = vi.fn();
    render(
      <WorkspaceTabs activeTab="global" trackerCount={3} onChange={onChange} />,
    );
    fireEvent.click(screen.getByRole("tab", { name: /my tracker/i }));
    expect(onChange).toHaveBeenCalledWith("tracker");
  });
});
