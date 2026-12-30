import {
  useAnalyticsOverview,
  useAnalyticsTimeSeries,
  useAnalyticsScoreCohorts,
} from "../hooks/useAnalyticsOverview";
import { KpiCards } from "../components/analytics/KpiCards";
import {
  FunnelChart,
  PerformanceChart,
} from "../components/analytics/AnalyticsCharts";
import {
  TopSkillsPanel,
  SkillGapsPanel,
} from "../components/analytics/SkillsPanels";
import { InsightsPanel } from "../components/analytics/InsightsPanel";
import {
  WeeklyTrendPanel,
  ScoreCohortsPanel,
} from "../components/analytics/TrendsPanels";

export default function AnalyticsPage() {
  const { data, isLoading } = useAnalyticsOverview();
  const { data: timeSeriesData } = useAnalyticsTimeSeries();
  const { data: cohortsData } = useAnalyticsScoreCohorts();

  const d = data?.data;

  if (isLoading) {
    return (
      <div className="p-8">
        <div className="animate-pulse space-y-6">
          <div className="h-8 bg-gray-200 rounded w-48" />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-64 bg-gray-200 rounded-xl" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Prepare chart data
  const funnelData = d?.pipelineFunnel
    ? Object.entries(d.pipelineFunnel).map(([stage, count]) => ({
        name: stage.charAt(0).toUpperCase() + stage.slice(1),
        value: count,
      }))
    : [];

  const performanceData = (d?.resumePerformance || []).map((p) => ({
    name:
      p.versionLabel.length > 25
        ? p.versionLabel.slice(0, 22) + "..."
        : p.versionLabel,
    usageCount: p.usageCount,
    callbackRate: Math.round(p.callbackRate * 100),
  }));

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold">Analytics & Insights</h1>
        <p className="text-muted-foreground mt-1">
          Learn from your application data to improve your job search.
        </p>
      </div>

      {/* KPI Row — benchmark tooltips live in KpiCards (AWKWARD #6) */}
      <KpiCards
        d={{
          totalApplications: d?.totalApplications ?? 0,
          interviewRate: d?.interviewRate ?? 0,
          offerRate: d?.offerRate ?? 0,
          averageATSScore: d?.averageATSScore ?? 0,
          thisWeekApplied: d?.thisWeekApplied ?? 0,
        }}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Pipeline Funnel */}
        <FunnelChart data={funnelData} />

        {/* Resume Performance */}
        <PerformanceChart data={performanceData} />
      </div>

      {/* Trend + score cohorts (#10) */}
      <WeeklyTrendPanel series={timeSeriesData?.data.series ?? []} />

      <ScoreCohortsPanel cohorts={cohortsData?.data.cohorts ?? []} />

      {/* Skills Analysis (extracted: SkillsPanels with match/gap tooltips) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top Skills */}
        <TopSkillsPanel skills={d?.topMatchingSkills ?? []} />

        {/* Skill Gaps */}
        <SkillGapsPanel gaps={d?.commonGaps ?? []} />
      </div>

      {/* Insights / Recommendations */}
      <InsightsPanel data={d} />
    </div>
  );
}
