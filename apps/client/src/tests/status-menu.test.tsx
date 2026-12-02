import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { StatusMenu } from "../components/tracker/StatusMenu";

const columns = [
  { key: "saved", label: "Saved" },
  { key: "applied", label: "Applied" },
  { key: "interview", label: "Interview" },
] as const;

function renderMenu(currentStatus = "applied") {
  const onStatusChange = vi.fn();
  render(
    <StatusMenu
      jobTitle="Senior Backend Engineer"
      currentStatus={currentStatus}
      columns={columns}
      onStatusChange={onStatusChange}
    />,
  );
  return { onStatusChange };
}

describe("StatusMenu keyboard fallback (no dnd-kit dep)", () => {
  it("exposes a menu with named items", () => {
    renderMenu();
    fireEvent.click(
      screen.getByRole("button", {
        name: /change status for senior backend engineer/i,
      }),
    );
    const menu = screen.getByRole("menu");
    expect(menu).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: /move to saved/i }),
    ).toBeInTheDocument();
  });

  it("moves focus with ArrowDown/ArrowUp and selects with Enter", () => {
    const { onStatusChange } = renderMenu();
    fireEvent.click(screen.getByRole("button", { name: /change status/i }));
    const saved = screen.getByRole("menuitem", { name: /move to saved/i });
    expect(document.activeElement).toBe(saved);
    fireEvent.keyDown(saved, { key: "ArrowDown" });
    // saved -> applied (disabled, skipped) -> interview
    expect(document.activeElement).toBe(
      screen.getByRole("menuitem", { name: /move to interview/i }),
    );
    fireEvent.keyDown(document.activeElement!, { key: "Enter" });
    expect(onStatusChange).toHaveBeenCalledWith("interview");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("closes on Escape and returns focus to the trigger", () => {
    renderMenu();
    const trigger = screen.getByRole("button", { name: /change status/i });
    fireEvent.click(trigger);
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);
  });
});
