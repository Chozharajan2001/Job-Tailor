/**
 * AnalyticsPage chart extraction (AWKWARD #6: charts lack context).
 * Same bars as the inline versions, plus benchmark tooltips: every funnel
 * row names its count and stage meaning, every callback badge explains
 * whether the rate is strong/typical/weak and what to do next.
 */

const STAGE_TIPS: Record<string, string> = {
  Saved: "funnel entry; every application starts here",
  Applied: "outreach volume; consistency here compounds downstream",
  Screening: "early filter; big drops mean keyword mismatch",
  Interview: "conversion point; 10-20% of applications is healthy",
  Offer: "closing stage; debrief every loss into a resume tweak",
  Rejected: "attrition; compare against the stage above it",
};

function stageTip(name: string): string {
  return (
    STAGE_TIPS[name] ?? "conversion stage; watch drop-off vs the previous bar"
  );
}

function callbackTip(rate: number): string {
  if (rate >= 20) return "strong; keep using this version as the template";
  if (rate >= 10) return "typical; test small tweaks to the summary";
  return "weak; tailor harder or retire this version";
}

export function FunnelChart({
  data,
}: {
  data: Array<{ name: string; value: number }>;
}) {
  if (!data.length) return null;

  const maxVal = Math.max(...data.map((d) => d.value), 1);
  const colors = [
    "#94a3b8",
    "#3b82f6",
    "#eab308",
    "#a855f7",
    "#22c55e",
    "#ef4444",
  ];

  return (
    <div className="bg-white rounded-xl border p-6 shadow-sm">
      <h2 className="font-semibold mb-4">Pipeline Funnel</h2>
      <div className="space-y-3">
        {data.map((item, i) => (
          <div
            key={item.name}
            className="flex items-center gap-3"
            title={`${item.name}: ${item.value} applications — ${stageTip(item.name)}`}
          >
            <span className="w-20 text-sm font-medium shrink-0">
              {item.name}
            </span>
            <div className="flex-1 h-9 bg-gray-50 rounded-lg overflow-hidden relative">
              <div
                className="h-full rounded-lg transition-all duration-700"
                style={{
                  width: `${(item.value / maxVal) * 100}%`,
                  backgroundColor: colors[i] || "#94a3b8",
                }}
              >
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-800">
                  {item.value}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PerformanceChart({
  data,
}: {
  data: Array<{ name: string; usageCount: number; callbackRate: number }>;
}) {
  if (!data.length) {
    return (
      <div className="bg-white rounded-xl border p-6 shadow-sm">
        <h2 className="font-semibold mb-4">Resume Performance Comparison</h2>
        <p className="text-center text-sm text-muted-foreground py-12">
          Generate multiple resume versions to compare performance.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border p-6 shadow-sm">
      <h2 className="font-semibold mb-4">Resume Version Performance</h2>
      <div className="space-y-4">
        {data.map((item) => (
          <div
            key={item.name}
            className="border rounded-lg p-3 hover:border-primary/30 transition-colors"
            title={`${item.name}: ${item.callbackRate}% callback rate — ${callbackTip(item.callbackRate)}`}
          >
            <div className="flex items-start justify-between mb-2">
              <span
                className="font-medium text-sm truncate pr-2"
                title={item.name}
              >
                {item.name}
              </span>
              <span
                className={`text-sm font-bold px-2 py-0.5 rounded ${item.callbackRate >= 20 ? "bg-green-50 text-green-700" : item.callbackRate >= 10 ? "bg-yellow-50 text-yellow-700" : "bg-gray-50 text-gray-600"}`}
              >
                {item.callbackRate}% callback
              </span>
            </div>
            <div className="flex gap-3 items-center">
              <span className="text-xs text-muted-foreground whitespace-nowrap">
                {item.usageCount} uses
              </span>
              <div className="flex-1 h-3 bg-gray-100 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${item.callbackRate >= 20 ? "bg-green-500" : item.callbackRate >= 10 ? "bg-yellow-500" : "bg-gray-300"}`}
                  style={{ width: `${Math.max(5, item.callbackRate)}%` }}
                />
              </div>
              <span className="text-[10px] text-muted-foreground w-8 text-right">
                {item.callbackRate}%
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
