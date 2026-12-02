import {
  useAnalyticsOverview,
  AnalyticsOverview,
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

// Local alias kept to minimize churn in component prop types below
type DashboardData = AnalyticsOverview;

export default function AnalyticsPage() {
  const { data, isLoading } = useAnalyticsOverview();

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

// ══════════════════════════════════════════════════════════════

function InsightsPanel({ data }: { data?: DashboardData }) {
  const insights = generateInsights(data);

  return (
    <div className="bg-gradient-to-r from-primary/5 to-indigo-50 rounded-xl border border-primary/10 p-6">
      <h2 className="font-semibold mb-3 flex items-center gap-2">
        💡 AI-Powered Recommendations
      </h2>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {insights.map((insight, i) => (
          <div
            key={i}
            className="flex items-start gap-3 bg-white/70 rounded-lg p-3 border border-white"
          >
            <span className="mt-0.5 text-base">{insight.icon}</span>
            <div>
              <p className="text-sm font-medium">{insight.title}</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {insight.detail}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function generateInsights(
  data?: DashboardData,
): Array<{ icon: string; title: string; detail: string }> {
  if (!data)
    return [
      {
        icon: "📊",
        title: "Start Tracking",
        detail:
          "Add jobs and generate resumes to unlock personalized insights.",
      },
    ];

  const insights: Array<{ icon: string; title: string; detail: string }> = [];
  const rate = data.interviewRate;

  if (rate >= 0.3)
    insights.push({
      icon: "🎯",
      title: "Strong Interview Rate!",
      detail: `Your ${(rate * 100).toFixed(0)}% interview rate is above average. Your tailored resumes are working!`,
    });
  else if (rate > 0)
    insights.push({
      icon: "⚡",
      title: "Boost Your Interview Rate",
      detail: `At ${(rate * 100).toFixed(0)}%, focus on improving ATS scores above 80 for better results.`,
    });
  else if (data.totalApplications > 0)
    insights.push({
      icon: "🚀",
      title: "Get Started",
      detail: `You have ${data.totalApplications} applications tracked. Generate resumes to start getting interviews.`,
    });

  if ((data.averageATSScore || 0) < 75)
    insights.push({
      icon: "📈",
      title: "Improve ATS Scores",
      detail: `Average score is ${data.averageATSScore}/100. Add missing skills and quantify achievements with metrics.`,
    });

  if ((data.thisWeekApplied || 0) < 3)
    insights.push({
      icon: "📝",
      title: "Apply More This Week",
      detail: `Only ${data.thisWeekApplied} applications this week. Target 5+ per week to increase your chances.`,
    });

  if (data.commonGaps && data.commonGaps.length > 0) {
    const gapNames = data.commonGaps
      .slice(0, 3)
      .map((g) => (typeof g === "string" ? g : g.skill));
    insights.push({
      icon: "💪",
      title: "Close Your Skill Gaps",
      detail: `Focus on learning: ${gapNames.join(", ")}. These appear in multiple JDs.`,
    });
  }

  if (insights.length === 0)
    insights.push({
      icon: "✨",
      title: "Looking Good!",
      detail:
        "Your metrics are healthy. Keep applying consistently and track results.",
    });

  return insights.slice(0, 4);
}
