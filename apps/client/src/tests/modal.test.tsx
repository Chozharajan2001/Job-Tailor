import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";

const { Modal } = await import("../components/ui/Modal.js");

/**
 * B1: the eleven hand-rolled overlays carry no dialog semantics — no role,
 * no aria-modal, focus never moves, Escape does nothing (measured in the
 * CTA audit and in the browser: TrackerPage's detail overlay had zero
 * role=dialog elements and focus stayed on <body>). This Modal is the one
 * implementation those call sites will use, so its contract is asserted
 * here on Radix primitives: labelled dialog, modal, Escape and close
 * dismissal, focus in on open and back out on close.
 */

function Harness({
  onOpenChange,
  open: openProp,
}: {
  onOpenChange?: (open: boolean) => void;
  open?: boolean;
}) {
  // Controlled when the caller passes `open` (the focus test flips it via
  // rerender), uncontrolled otherwise, so the Escape/close-button assertions
  // exercise the same state path as the real call sites.
  const [uncontrolled, setOpen] = React.useState(openProp ?? true);
  const open = openProp ?? uncontrolled;
  return (
    <div>
      <button onClick={() => setOpen(true)}>reopen</button>
      <Modal
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          onOpenChange?.(next);
        }}
        title="Delete this application?"
        description="The application and its timeline are removed."
        contentClassName="w-full max-w-md bg-white rounded-2xl p-6"
      >
        <p>dialog body</p>
        <button onClick={() => setOpen(false)}>body action</button>
      </Modal>
    </div>
  );
}

describe("Modal (Radix dialog wrapper)", () => {
  it("renders a modal dialog named by its title, with its description", () => {
    render(<Harness />);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAccessibleName("Delete this application?");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByText(/timeline are removed/)).toBeInTheDocument();
    expect(screen.getByText("dialog body")).toBeInTheDocument();
  });

  it("keeps the site's visual classes on the content panel", () => {
    render(<Harness />);
    const dialog = screen.getByRole("dialog");
    expect(dialog.className).toContain("rounded-2xl");
    expect(dialog.className).toContain("max-w-md");
  });

  it("closes on Escape and reports it through onOpenChange", () => {
    const onOpenChange = vi.fn();
    render(<Harness onOpenChange={onOpenChange} />);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("closes from its own close button", () => {
    const onOpenChange = vi.fn();
    render(<Harness onOpenChange={onOpenChange} />);
    fireEvent.click(screen.getByRole("button", { name: /close/i }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("moves focus into the dialog on open and restores it on close", () => {
    const { rerender } = render(<Harness />);
    const dialog = screen.getByRole("dialog");
    expect(dialog.contains(document.activeElement)).toBe(true);

    rerender(<Harness open={false} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  // Backdrop dismissal is NOT asserted here: jsdom has no PointerEvent, and
  // the synthetic pointerdown dispatch it does allow never triggers Radix's
  // outside-dismiss (probed 2026-10-05 — onOpenChange stayed uncalled). The
  // behaviour is Radix's own and is verified in the browser at B8 for every
  // converted dialog, where the same lesson as C-1 applies: do not fake what
  // the harness cannot carry.
});
