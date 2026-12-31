export interface DashboardOverviewLike {
  totalApplications?: number;
  averageATSScore?: number;
  pipelineFunnel?: Record<string, number>;
}

/**
 * A dashboard is "empty" for onboarding purposes when the user has made
 * no progress yet: no applications, an all-zero pipeline funnel, and no
 * ATS score recorded. Established users (any progress) never see the
 * 3-step card.
 *
 * Missing data (undefined/null) is unknown, not empty: it means the
 * overview has not loaded or failed to load, and callers must handle
 * that state (loading/error) separately - never render it as a
 * brand-new account (AUD-20).
 */
export function isDashboardEmpty(
  d: DashboardOverviewLike | undefined | null,
): boolean {
  if (!d) return false;
  const funnelTotal = Object.values(d.pipelineFunnel ?? {}).reduce(
    (sum, count) => sum + (Number(count) || 0),
    0,
  );
  return (
    (d.totalApplications ?? 0) === 0 &&
    funnelTotal === 0 &&
    (d.averageATSScore ?? 0) === 0
  );
}

export interface OnboardingStep {
  title: string;
  description: string;
  path: string;
  cta: string;
}

export const ONBOARDING_STEPS: readonly OnboardingStep[] = [
  {
    title: "Complete your profile",
    description:
      "Add skills, experience and projects - this is what resumes are tailored from.",
    path: "/profile",
    cta: "Set up profile",
  },
  {
    title: "Add a job and parse the JD",
    description:
      "Paste a job description on the Jobs page and parse it with AI.",
    path: "/jobs",
    cta: "Add a job",
  },
  {
    title: "Generate your tailored resume",
    description:
      "Tailor your resume to the job, check the ATS score, and export the PDF.",
    path: "/tailor",
    cta: "Open Resume Tailor",
  },
];
