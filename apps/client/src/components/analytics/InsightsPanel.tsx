import type { AnalyticsOverview } from "../../hooks/useAnalyticsOverview";

// Local alias kept to match the page's previous prop type name
type DashboardData = AnalyticsOverview;

export function InsightsPanel({ data }: { data?: DashboardData }) {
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

export function generateInsights(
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
