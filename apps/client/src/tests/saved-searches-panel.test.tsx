import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { SavedSearchesPanel } from "../components/jobs/SavedSearchesPanel";

const searches = [
  {
    _id: "s1",
    name: "Backend Berlin",
    query: "node",
    filters: { location: "Berlin", workType: "remote" },
    alertSubscription: { inAppEnabled: true },
  },
];

describe("SavedSearchesPanel extraction", () => {
  it("renders saved searches with named actions", () => {
    render(
      <SavedSearchesPanel
        savedSearches={searches}
        onRunSearch={() => {}}
        onToggleAlerts={() => {}}
        onDelete={() => {}}
      />,
    );
    expect(screen.getByText(/saved search alerts/i)).toBeInTheDocument();
    expect(screen.getByText("Backend Berlin")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /run backend berlin search/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /delete backend berlin alert/i }),
    ).toBeInTheDocument();
  });

  it("wires run, toggle and delete", () => {
    const onRun = vi.fn();
    const onToggle = vi.fn();
    const onDelete = vi.fn();
    render(
      <SavedSearchesPanel
        savedSearches={searches}
        onRunSearch={onRun}
        onToggleAlerts={onToggle}
        onDelete={onDelete}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: /run backend berlin search/i }),
    );
    expect(onRun).toHaveBeenCalledWith(searches[0]);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(onToggle).toHaveBeenCalledWith("s1", false);
    fireEvent.click(
      screen.getByRole("button", { name: /delete backend berlin alert/i }),
    );
    expect(onDelete).toHaveBeenCalledWith("s1");
  });

  it("shows an empty state with no saved searches", () => {
    render(
      <SavedSearchesPanel
        savedSearches={[]}
        onRunSearch={() => {}}
        onToggleAlerts={() => {}}
        onDelete={() => {}}
      />,
    );
    expect(screen.getByText(/no saved search alerts/i)).toBeInTheDocument();
  });
});
