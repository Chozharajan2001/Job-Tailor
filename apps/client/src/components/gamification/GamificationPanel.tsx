import { Trophy, Flame, Medal } from "lucide-react";
import { toast } from "react-hot-toast";
import {
  useGamification,
  useUpdateGamificationSettings,
  type GamificationSummary,
} from "../../hooks/useGamification";

/**
 * Dashboard progress surface (#22): season/lifetime points, streak,
 * today's daily-goal progress, next badge, and badges earned this
 * season. Purely presentational - every number comes from the server
 * summary (derived from the append-only points ledger); there is no
 * client-side counter to click or farm.
 *
 * Hidden entirely when the user has opted out; the opt-out itself
 * lives here (one click) and re-enabling is in Settings.
 */

function ProgressBar({
  label,
  current,
  target,
}: {
  label: string;
  current: number;
  target: number;
}) {
  const pct = target > 0 ? Math.min(100, (current / target) * 100) : 0;
  return (
    <div>
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{label}</span>
        <span>
          {current}/{target}
        </span>
      </div>
      <div
        className="mt-1 h-2 rounded-full bg-gray-100 overflow-hidden"
        role="progressbar"
        aria-label={label}
        aria-valuenow={current}
        aria-valuemax={target}
      >
        <div
          className="h-full rounded-full bg-primary transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function GamificationPanelView({
  summary,
  onOptOut,
  optingOut,
}: {
  summary: GamificationSummary;
  onOptOut?: () => void;
  optingOut?: boolean;
}) {
  if (!summary.enabled) return null;

  const { dailyGoals } = summary.settings;
  const next = summary.nextBadge;

  return (
    <section
      aria-label="Your progress"
      className="bg-white rounded-xl border p-6 shadow-sm space-y-4"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <Trophy className="w-5 h-5 text-amber-500" /> Your progress
          <span className="text-xs font-normal text-muted-foreground">
            {summary.seasonId} season
          </span>
        </h2>
        {onOptOut && (
          <button
            type="button"
            onClick={onOptOut}
            disabled={optingOut}
            className="text-xs text-muted-foreground hover:text-foreground cursor-pointer disabled:opacity-50"
          >
            Turn off progress
          </button>
        )}
      </div>

      <div className="grid grid-cols-3 gap-4 text-center">
        <div>
          <p className="text-2xl font-bold">{summary.seasonPoints}</p>
          <p className="text-xs text-muted-foreground">Season points</p>
        </div>
        <div>
          <p className="text-2xl font-bold">{summary.lifetimePoints}</p>
          <p className="text-xs text-muted-foreground">Lifetime points</p>
        </div>
        <div>
          <p className="text-2xl font-bold flex items-center justify-center gap-1">
            <Flame className="w-5 h-5 text-orange-500" />
            {summary.streak}
          </p>
          <p className="text-xs text-muted-foreground">Day streak</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {dailyGoals.tailored > 0 ? (
          <ProgressBar
            label={`Tailored today`}
            current={summary.today.tailored}
            target={dailyGoals.tailored}
          />
        ) : (
          <p className="text-xs text-muted-foreground">
            Tailored today: {summary.today.tailored} (no daily goal set)
          </p>
        )}
        {dailyGoals.applied > 0 ? (
          <ProgressBar
            label={`Applied today`}
            current={summary.today.applied}
            target={dailyGoals.applied}
          />
        ) : (
          <p className="text-xs text-muted-foreground">
            Applied today: {summary.today.applied} (no daily goal set)
          </p>
        )}
      </div>

      {next && (
        <ProgressBar
          label={`Next badge: ${next.label}`}
          current={next.current}
          target={next.target}
        />
      )}

      {summary.badges.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {summary.badges.map((badge) => (
            <span
              key={badge.badgeId}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 text-amber-800 text-sm font-medium rounded-full border border-amber-200"
              title={`${badge.label} (${badge.tier}) - earned ${new Date(badge.earnedAt).toLocaleDateString()}`}
            >
              <Medal className="w-4 h-4" /> {badge.label}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

export default function GamificationPanel() {
  const { data } = useGamification();
  const updateSettings = useUpdateGamificationSettings();
  const summary = data?.data;

  if (!summary || !summary.enabled) return null;

  return (
    <GamificationPanelView
      summary={summary}
      optingOut={updateSettings.isPending}
      onOptOut={() =>
        updateSettings.mutate(
          { optOut: true },
          {
            onSuccess: () => toast.success("Progress turned off."),
            onError: () => toast.error("Could not turn off progress."),
          },
        )
      }
    />
  );
}
