interface KpiInput {
  totalApplications: number;
  interviewRate: number;
  offerRate: number;
  averageATSScore: number;
  thisWeekApplied: number;
}

interface Kpi {
  label: string;
  value: string | number;
  sub: string;
  /** Benchmark + action — rendered as the card's accessible tooltip. */
  tip: string;
}

/**
 * Analytics KPI row with benchmark context (AWKWARD #6: charts lack
 * context). Numbers alone ("Interview Rate: 15%") don't tell the user
 * whether that's good or what to do; each card carries a benchmark tooltip
 * plus its sub-line stays as the personal count.
 */
export function KpiCards({ d }: { d: KpiInput }) {
  const kpis: Kpi[] = [
    {
      label: "Total Applications",
      value: d.totalApplications,
      sub: "all time",
      tip: "Total Applications — volume baseline: 5-15 targeted applications per week beats spray-and-pray.",
    },
    {
      label: "Interview/Offer Rate",
      value: `${Math.round(d.interviewRate * 100)}%`,
      sub: `${Math.round(d.interviewRate * d.totalApplications)} reached interview`,
      tip: "Interview/Offer Rate — industry 10-20% interview rate for tech roles; below 10%, tailor more and raise ATS before applying.",
    },
    {
      label: "Offer Rate",
      value: `${Math.round(d.offerRate * 100)}%`,
      sub: `${Math.round(d.offerRate * d.totalApplications)} offers received`,
      tip: "Offer Rate — offers lag interviews; debrief every rejection into one resume tweak for the next application.",
    },
    {
      label: "Avg ATS Score",
      value: `${d.averageATSScore}/100`,
      sub: "across all resumes",
      tip: "Avg ATS Score — aim 75+ before applying; 50-74 means tailor first; below 50 rewrite the summary and skills.",
    },
    {
      label: "This Week",
      value: d.thisWeekApplied,
      sub: "applications sent",
      tip: "This Week — consistency beats bursts: one tailored application a day compounds faster than weekend batches.",
    },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
      {kpis.map((kpi) => (
        <div
          key={kpi.label}
          title={kpi.tip}
          aria-label={`${kpi.label}: ${kpi.value}. ${kpi.tip}`}
          className="bg-white rounded-xl border p-5 shadow-sm"
        >
          <p className="text-sm text-muted-foreground">{kpi.label}</p>
          <p className="text-3xl font-bold mt-1">{kpi.value}</p>
          <p className="text-xs text-muted-foreground mt-1">{kpi.sub}</p>
        </div>
      ))}
    </div>
  );
}
