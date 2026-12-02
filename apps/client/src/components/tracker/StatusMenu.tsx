import { useEffect, useRef, useState } from "react";

interface StatusColumn {
  key: string;
  label: string;
}

interface StatusMenuProps {
  jobTitle: string;
  currentStatus: string;
  columns: ReadonlyArray<StatusColumn>;
  onStatusChange: (status: string) => void;
}

/**
 * Keyboard-accessible fallback for Kanban status changes (no dnd-kit dep).
 * The drag handle covers pointer users; this menu is the operable path for
 * keyboard and screen-reader users: trigger -> menu -> Arrow/Home/End ->
 * Enter selects, Escape closes and returns focus to the trigger.
 */
export function StatusMenu({
  jobTitle,
  currentStatus,
  columns,
  onStatusChange,
}: StatusMenuProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const enabledIndexes = columns
    .map((c, i) => (c.key === currentStatus ? -1 : i))
    .filter((i) => i >= 0);

  useEffect(() => {
    if (open && enabledIndexes.length > 0) {
      itemRefs.current[enabledIndexes[0]!]?.focus();
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  function close(returnFocus = true) {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }

  function moveFocus(from: number, delta: 1 | -1) {
    if (enabledIndexes.length === 0) return;
    const pos = enabledIndexes.indexOf(from);
    const next =
      enabledIndexes[
        (pos + delta + enabledIndexes.length) % enabledIndexes.length
      ]!;
    itemRefs.current[next]?.focus();
  }

  function onMenuKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
      return;
    }
    const active = itemRefs.current.findIndex(
      (el) => el === document.activeElement,
    );
    if (e.key === "Enter" || e.key === " ") {
      const el = itemRefs.current[active];
      if (el && !el.disabled) {
        e.preventDefault();
        el.click();
      }
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      moveFocus(active, 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      moveFocus(active, -1);
    } else if (e.key === "Home") {
      e.preventDefault();
      itemRefs.current[enabledIndexes[0]!]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      itemRefs.current[enabledIndexes[enabledIndexes.length - 1]!]?.focus();
    }
  }

  return (
    <div className="relative ml-2 shrink-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (open) close(false);
          else setOpen(true);
        }}
        aria-label={`Change status for ${jobTitle}`}
        aria-expanded={open}
        aria-haspopup="menu"
        className="text-gray-400 hover:text-gray-600 p-0.5 cursor-pointer"
      >
        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
          <path d="M10 6a2 2 0 110-4 2 2 0 010 4zM10 12a2 2 0 110-4 2 2 0 010 4zM10 18a2 2 0 110-4 2 2 0 010 4z" />
        </svg>
      </button>
      {open && (
        <div
          role="menu"
          aria-label={`Move ${jobTitle} to stage`}
          onKeyDown={onMenuKeyDown}
          onClick={(e) => e.stopPropagation()}
          className="absolute right-0 top-6 bg-white border rounded-lg shadow-xl z-10 py-1 min-w-[140px]"
        >
          {columns.map((col, i) => (
            <button
              key={col.key}
              ref={(el) => {
                itemRefs.current[i] = el;
              }}
              type="button"
              role="menuitem"
              disabled={col.key === currentStatus}
              onClick={() => {
                onStatusChange(col.key);
                close(false);
              }}
              className={`block w-full text-left px-3 py-1.5 text-sm cursor-pointer hover:bg-gray-50 ${col.key === currentStatus ? "font-medium text-primary bg-primary/5 cursor-default" : ""}`}
            >
              Move to {col.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
