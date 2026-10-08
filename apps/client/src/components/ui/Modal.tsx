import React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";

export interface ModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Rendered as Dialog.Title — the dialog's accessible name. */
  title: string;
  /** Optional Dialog.Description; a visually hidden one is supplied otherwise. */
  description?: string;
  children: React.ReactNode;
  /** Visual classes for the panel: background, padding, width, rounding. */
  contentClassName?: string;
  /** Visual classes for the overlay (e.g. darker, blurred backgrounds). */
  overlayClassName?: string;
  /** Default true — the X button labelled "Close". */
  showClose?: boolean;
  /**
   * Render the title visually hidden so a call site can draw its own header
   * (icon, centred heading) while the dialog keeps its accessible name.
   */
  titleSrOnly?: boolean;
}

/**
 * The one dialog implementation for the app (B1): Radix supplies role=dialog,
 * aria-modal, the focus trap, Escape and backdrop dismissal, and focus
 * restoration, which the eleven hand-rolled overlays each lacked. Base classes
 * only position and bound the panel; visual styling arrives per site through
 * contentClassName so site classes never fight defaults.
 */
export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  contentClassName = "",
  overlayClassName = "",
  showClose = true,
  titleSrOnly = false,
}: ModalProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay
          className={`fixed inset-0 bg-black/40 z-50 ${overlayClassName}`}
        />
        <Dialog.Content
          // Radix 1.1.15 does not render aria-modal itself; this dialog is
          // always modal, so it is declared here rather than assumed.
          aria-modal="true"
          className={`fixed top-1/2 left-1/2 z-50 max-h-[85vh] -translate-x-1/2 -translate-y-1/2 overflow-y-auto focus:outline-none ${contentClassName}`}
        >
          {titleSrOnly ? (
            <>
              <Dialog.Title className="sr-only">{title}</Dialog.Title>
              {showClose && (
                <Dialog.Close asChild>
                  <button
                    type="button"
                    aria-label="Close"
                    className="absolute right-3 top-3 p-1 rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </Dialog.Close>
              )}
            </>
          ) : (
            <div className="flex items-start justify-between gap-4">
              <Dialog.Title className="text-lg font-bold text-gray-900">
                {title}
              </Dialog.Title>
              {showClose && (
                <Dialog.Close asChild>
                  <button
                    type="button"
                    aria-label="Close"
                    className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </Dialog.Close>
              )}
            </div>
          )}
          <Dialog.Description
            className={
              description
                ? titleSrOnly
                  ? "sr-only"
                  : "text-sm text-gray-500 mt-1"
                : "sr-only"
            }
          >
            {description ?? title}
          </Dialog.Description>
          <div className="mt-4">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
