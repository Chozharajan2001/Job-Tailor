import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../services/api";
import { queryKeys } from "../lib/queryKeys";

/**
 * Gamification summary (#22) - single source of truth for the
 * GET /gamification/me payload: points, streak, today's goal progress,
 * earned badges, and the next badge to chase. All values are computed
 * server-side from the append-only points ledger.
 */
export type GamificationTier = "bronze" | "silver" | "gold";

export interface GamificationBadge {
  badgeId: string;
  label: string;
  tier: GamificationTier;
  earnedAt: string;
}

export interface GamificationNextBadge {
  badgeId: string;
  label: string;
  tier: GamificationTier;
  current: number;
  target: number;
}

export interface GamificationSummary {
  enabled: boolean;
  optOut: boolean;
  settings: {
    optOut: boolean;
    dailyGoals: { tailored: number; applied: number };
  };
  seasonId: string;
  seasonPoints: number;
  lifetimePoints: number;
  streak: number;
  today: { tailored: number; applied: number; points: number };
  badges: GamificationBadge[];
  nextBadge: GamificationNextBadge | null;
}

export interface GamificationSettingsPatch {
  optOut?: boolean;
  dailyGoals?: { tailored?: number; applied?: number };
}

/** Dashboard progress surface data (#22). retry:false matches the analytics hooks. */
export function useGamification() {
  return useQuery({
    queryKey: queryKeys.gamification.me(),
    queryFn: () => api.get<GamificationSummary>("/gamification/me"),
    retry: false,
  });
}

/**
 * Settings update (#22): opt-out toggle + daily goals. Invalidates the
 * summary query so the dashboard surface reacts immediately (e.g. hides
 * on opt-out).
 */
export function useUpdateGamificationSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (patch: GamificationSettingsPatch) =>
      api.put<GamificationSummary>("/gamification/settings", patch),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.gamification.me(),
      });
    },
  });
}
