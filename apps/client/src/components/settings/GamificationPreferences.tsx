import { SkeletonBlock } from "../ui/Loading";
import { useEffect, useState } from "react";
import { Trophy } from "lucide-react";
import { toast } from "react-hot-toast";
import {
  useGamification,
  useUpdateGamificationSettings,
} from "../../hooks/useGamification";

/**
 * Gamification preferences (#22) - Settings surface: on/off toggle and
 * user-settable daily goals (0 = no goal). Mirrors EmailDigestPreferences:
 * local state seeded from the server summary, one Save writes both.
 * Points still only ever come from real server-side events.
 */
export default function GamificationPreferences() {
  const { data, isLoading } = useGamification();
  const saved = data?.data;
  const [enabled, setEnabled] = useState(true);
  const [tailoredGoal, setTailoredGoal] = useState(1);
  const [appliedGoal, setAppliedGoal] = useState(1);

  useEffect(() => {
    if (!saved) return;
    setEnabled(!saved.settings.optOut);
    setTailoredGoal(saved.settings.dailyGoals.tailored);
    setAppliedGoal(saved.settings.dailyGoals.applied);
  }, [saved]);

  const updateMutation = useUpdateGamificationSettings();

  const dirty =
    saved !== undefined &&
    (enabled !== !saved.settings.optOut ||
      tailoredGoal !== saved.settings.dailyGoals.tailored ||
      appliedGoal !== saved.settings.dailyGoals.applied);

  function save() {
    updateMutation.mutate(
      {
        optOut: !enabled,
        dailyGoals: { tailored: tailoredGoal, applied: appliedGoal },
      },
      {
        onSuccess: () => toast.success("Progress preferences saved."),
        onError: () => toast.error("Could not save progress preferences."),
      },
    );
  }

  const goalOptions = [0, 1, 2, 3, 4, 5];

  return (
    <div className="bg-white rounded-xl border p-5 shadow-sm space-y-3">
      <h2 className="font-semibold flex items-center gap-2">
        <Trophy className="w-4 h-4" /> Progress &amp; daily goals
      </h2>
      {isLoading ? (
        <SkeletonBlock className="h-16" />
      ) : (
        <>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="w-4 h-4 cursor-pointer"
            />
            Show progress and earn points for real activity
          </label>
          <div className="flex flex-wrap items-end gap-4">
            <label className="text-sm space-y-1">
              <span className="block text-muted-foreground">
                Resumes tailored per day
              </span>
              <select
                aria-label="Daily tailored goal"
                value={tailoredGoal}
                disabled={!enabled}
                onChange={(e) => setTailoredGoal(Number(e.target.value))}
                className="px-3 py-2 border rounded-lg text-sm"
              >
                {goalOptions.map((n) => (
                  <option key={n} value={n}>
                    {n === 0 ? "No goal" : n}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm space-y-1">
              <span className="block text-muted-foreground">
                Applications per day
              </span>
              <select
                aria-label="Daily applied goal"
                value={appliedGoal}
                disabled={!enabled}
                onChange={(e) => setAppliedGoal(Number(e.target.value))}
                className="px-3 py-2 border rounded-lg text-sm"
              >
                {goalOptions.map((n) => (
                  <option key={n} value={n}>
                    {n === 0 ? "No goal" : n}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              disabled={!dirty || updateMutation.isPending}
              onClick={save}
              className="px-4 py-2 bg-primary text-white text-sm font-semibold rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {updateMutation.isPending ? "Saving?" : "Save"}
            </button>
          </div>
          <p className="text-xs text-muted-foreground">
            Points come from real activity - tailoring a resume, applying,
            reaching interview or offer stages. Turning this off hides your
            progress and stops new points; your history is kept.
          </p>
        </>
      )}
    </div>
  );
}
