import { describe, it, expect } from "vitest";
import type { KeyboardCoordinateGetter } from "@dnd-kit/core";
import { kanbanKeyboardCoordinates } from "../components/tracker/keyboard-coordinates";

const ctx = {
  currentCoordinates: { x: 100, y: 50 },
} as unknown as Parameters<KeyboardCoordinateGetter>[1];
const ev = (code: string) => ({ code }) as unknown as KeyboardEvent;

describe("kanbanKeyboardCoordinates (#12)", () => {
  it("moves by 25px steps on arrow keys", () => {
    expect(kanbanKeyboardCoordinates(ev("ArrowRight"), ctx)).toEqual({
      x: 125,
      y: 50,
    });
    expect(kanbanKeyboardCoordinates(ev("ArrowLeft"), ctx)).toEqual({
      x: 75,
      y: 50,
    });
    expect(kanbanKeyboardCoordinates(ev("ArrowDown"), ctx)).toEqual({
      x: 100,
      y: 75,
    });
    expect(kanbanKeyboardCoordinates(ev("ArrowUp"), ctx)).toEqual({
      x: 100,
      y: 25,
    });
  });

  it("jumps to the extremes on Home/End (first/last column)", () => {
    expect(kanbanKeyboardCoordinates(ev("Home"), ctx)?.x).toBeLessThan(-1000);
    expect(kanbanKeyboardCoordinates(ev("End"), ctx)?.x).toBeGreaterThan(1000);
  });

  it("ignores unrelated keys (undefined = no movement)", () => {
    expect(kanbanKeyboardCoordinates(ev("KeyA"), ctx)).toBeUndefined();
    expect(kanbanKeyboardCoordinates(ev("Space"), ctx)).toBeUndefined();
  });
});
