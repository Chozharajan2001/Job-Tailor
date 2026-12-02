import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { WatchesPanel } from "../components/jobs/WatchesPanel";

const watches = [
  { _id: "w1", type: "company", value: "Stripe", isEnabled: true },
  { _id: "w2", type: "title", value: "SRE", isEnabled: false },
];

describe("WatchesPanel extraction", () => {
  it("renders the form and watch list with named actions", () => {
    render(
      <WatchesPanel
        watches={watches}
        newWatchValue=""
        onNewWatchValueChange={() => {}}
        newWatchType="company"
        onNewWatchTypeChange={() => {}}
        creating={false}
        onCreate={() => {}}
        onToggle={() => {}}
        onDelete={() => {}}
      />,
    );
    expect(screen.getByText(/keyword watches/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/google, sre/i)).toBeInTheDocument();
    expect(screen.getByText("Stripe")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /delete stripe watch/i }),
    ).toBeInTheDocument();
  });

  it("wires create, toggle and delete", () => {
    const onCreate = vi.fn();
    const onToggle = vi.fn();
    const onDelete = vi.fn();
    const onValue = vi.fn();
    render(
      <WatchesPanel
        watches={watches}
        newWatchValue="Acme"
        onNewWatchValueChange={onValue}
        newWatchType="company"
        onNewWatchTypeChange={() => {}}
        creating={false}
        onCreate={onCreate}
        onToggle={onToggle}
        onDelete={onDelete}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /^add$/i }));
    expect(onCreate).toHaveBeenCalledTimes(1);
    const boxes = screen.getAllByRole("checkbox");
    fireEvent.click(boxes[0]!);
    expect(onToggle).toHaveBeenCalledWith("w1", false);
    fireEvent.click(
      screen.getByRole("button", { name: /delete stripe watch/i }),
    );
    expect(onDelete).toHaveBeenCalledWith("w1");
  });

  it("shows an empty state with no watches", () => {
    render(
      <WatchesPanel
        watches={[]}
        newWatchValue=""
        onNewWatchValueChange={() => {}}
        newWatchType="company"
        onNewWatchTypeChange={() => {}}
        creating={false}
        onCreate={() => {}}
        onToggle={() => {}}
        onDelete={() => {}}
      />,
    );
    expect(screen.getByText(/no watches configured/i)).toBeInTheDocument();
  });
});
