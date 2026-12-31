import { Loader2 } from "lucide-react";

/**
 * Standard loading states (#12 standardization).
 *
 * Rules for new code:
 * - Page-level initial load -> PageSkeleton / CardSkeleton (never a
 *   blank screen or a lone spinner).
 * - List/panel initial load -> ListSkeleton / SkeletonBlock.
 * - Inline pending action -> Spinner + the button's busy label
 *   (e.g. "Exporting…"); never a frozen-looking button.
 * - The processing state in ProfileUploadModal (animated icon +
 *   cycling phase text) is the one deliberate exception: it is a
 *   designed progress narrative, not a skeleton.
 */

export function Spinner({
  className = "w-4 h-4",
  label = "Loading",
}: {
  className?: string;
  label?: string;
}) {
  return (
    <Loader2
      className={`animate-spin ${className}`}
      role="status"
      aria-label={label}
    />
  );
}

export function SkeletonBlock({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse bg-gray-200 rounded-xl ${className}`}
    />
  );
}

export function CardSkeleton({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`bg-white border rounded-xl p-5 shadow-sm space-y-3 ${className}`}
    >
      <div className="animate-pulse h-4 bg-gray-200 rounded w-1/3" />
      <div className="animate-pulse h-16 bg-gray-100 rounded-xl" />
    </div>
  );
}

export function ListSkeleton({
  rows = 5,
  rowClassName = "h-28",
  label = "Loading",
}: {
  rows?: number;
  rowClassName?: string;
  label?: string;
}) {
  return (
    <div aria-label={label} aria-busy="true" className="space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <SkeletonBlock key={i} className={rowClassName} />
      ))}
    </div>
  );
}

export function PageSkeleton({
  cardCount = 4,
  cardClassName = "h-32",
  gridClassName = "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6",
}: {
  cardCount?: number;
  cardClassName?: string;
  gridClassName?: string;
}) {
  return (
    <div aria-label="Loading page" aria-busy="true" className="space-y-6">
      <SkeletonBlock className="h-8 w-48" />
      <div className={gridClassName}>
        {Array.from({ length: cardCount }).map((_, i) => (
          <SkeletonBlock key={i} className={cardClassName} />
        ))}
      </div>
    </div>
  );
}

export function InlineLoading({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2 text-sm text-muted-foreground">
      <Spinner />
      <span>{label}</span>
    </div>
  );
}
