import type { KeyboardCoordinateGetter } from "@dnd-kit/core";

/**
 * Keyboard coordinate getter for the tracker kanban (#12).
 *
 * The upstream preset (arrow keys +/-25px, Home/End to the extremes)
 * ships in @dnd-kit/accessibility, not @dnd-kit/core v6. Replicating
 * those semantics locally keeps the dependency surface unchanged -
 * the getter is pure and unit-tested in
 * tracker-keyboard-coordinates.test.ts.
 */
export const kanbanKeyboardCoordinates: KeyboardCoordinateGetter = (
  event,
  { currentCoordinates },
) => {
  switch (event.code) {
    case "ArrowLeft":
      return { ...currentCoordinates, x: currentCoordinates.x - 25 };
    case "ArrowRight":
      return { ...currentCoordinates, x: currentCoordinates.x + 25 };
    case "ArrowUp":
      return { ...currentCoordinates, y: currentCoordinates.y - 25 };
    case "ArrowDown":
      return { ...currentCoordinates, y: currentCoordinates.y + 25 };
    case "Home":
      return { ...currentCoordinates, x: -99999 };
    case "End":
      return { ...currentCoordinates, x: 99999 };
    default:
      return undefined;
  }
};
