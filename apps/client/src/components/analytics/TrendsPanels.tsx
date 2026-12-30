/**
 * Analytics depth panels (#10): weekly trend + score-band cohorts.
 *
 * Same hand-rolled bar style and benchmark-tip pattern as
 * AnalyticsCharts (AWKWARD #6) - no chart library. Trends are
 * retrospective: a week bucket counts applications CREATED that week
 * by their CURRENT status, which the footnote states plainly.
 */
import type {
  ScoreCohort,
  TimeSeriesPoint,
} from "../../hooks/useAnalyticsOverview";

function weekTip(p: TimeSeriesPoint): string {
  const rate = Math.round(p.interviewRate * 100);
  const avg =
    p.avgAtsScore === null
      ? "avg ATS n/a (no scored resumes)"
      : `avg ATS ${p.avgAtsScore}`;
  return `Week of ${p.weekStart}: ${p.applications} applications, ${p.interviews} reached interview (${rate}%) - ${avg}`;
}

function BarGroup({
  label,
  series,
  color,
  heightFor,
}: {
  label: string;
  series: TimeSeriesPoint[];
  color: string;
  heightFor: (p: TimeSeriesPoint) => number;
}) {
  return (
    <div>
      <p className="text-xs font-semibold text-muted-foreground mb-1.5">
        {label}
      </p>
      <div className="flex items-end gap-1 h-24">
        {series.map((p) => (
          <div
            key={p.weekStart}
            className="flex-1 h-full bg-gray-50 rounded-t-md flex items-end"
            title={weekTip(p)}
          >
            <div
              className="w-full rounded-t-md transition-all duration-700"
              style={{ height: `${heightFor(p)}%`, backgroundColor: color }}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

export function WeeklyTrendPanel({ series }: { series: TimeSeriesPoint[] }) {
  const total = series.reduce((sum, p) => sum + p.applications, 0);
  const maxApps = Math.max(...series.map((p) => p.applications), 1);
  const maxRate = Math.max(...series.map((p) => p.interviewRate), 0.01);
  const first = series[0]?.weekStart;
  const last = series[series.length - 1]?.weekStart;

  return (
    <div
      className="bg-white rounded-xl border p-6 shadow-sm space-y-5"
      title="Benchmark: a 10-20% interview rate is healthy for tech roles; a rising avg ATS line with rising interviews means tailoring is working."
    >
      <h2 className="font-semibold">Trend - last {series.length} weeks</h2>
      {total === 0 ? (
        <p className="text-sm text-muted-foreground">
          No applications yet - weekly volume, interview rate and average ATS
          will appear here as you apply.
        </p>
      ) : (
        <>
          <BarGroup
            label="Applications per week"
            series={series}
            color="#3b82f6"
            heightFor={(p) => (p.applications / maxApps) * 100}
          />
          <BarGroup
            label="Interview rate (current status)"
            series={series}
            color="#a855f7"
            heightFor={(p) => (p.interviewRate / maxRate) * 100}
          />
          <BarGroup
            label="Avg ATS score of applications sent"
            series={series}
            color="#22c55e"
            heightFor={(p) => ((p.avgAtsScore ?? 0) / 100) * 100}
          />
          {first && last ? (
            <div className="flex justify-between text-[10px] text-muted-foreground">
              <span>{first}</span>
              <span>{last}</span>
            </div>
          ) : null}
          <p className="text-xs text-muted-foreground">
            Weeks are UTC Mondays. Interview rate uses each application&apos;s
            current status (interview/offer), so older weeks show where those
            applications stand now, not how they looked at the time.
          </p>
        </>
      )}
    </div>
  );
}

const BAND_COLORS: Record<string, string> = {
  "0-49": "#ef4444",
  "50-74": "#eab308",
  "75+": "#22c55e",
  "no-score": "#94a3b8",
};

export function ScoreCohortsPanel({ cohorts }: { cohorts: ScoreCohort[] }) {
  const total = cohorts.reduce((sum, c) => sum + c.count, 0);

  return (
    <div
      className="bg-white rounded-xl border p-6 shadow-sm"
      title="Aim to apply at 75+ ATS. If lower bands convert just as well, score is not your bottleneck; if 75+ converts far better, tailor harder before applying."
    >
      <h2 className="font-semibold mb-4">Score bands vs interview rate</h2>
      {total === 0 ? (
        <p className="text-sm text-muted-foreground">
          No applications yet - score-band conversion will appear here once you
          apply with tailored resumes.
        </p>
      ) : (
        <>
          <div className="space-y-3">
            {cohorts.map((c) => {
              const pct = Math.round(c.interviewRate * 100);
              const smallSample = c.count > 0 && c.count < 10;
              return (
                <div
                  key={c.band}
                  className="flex items-center gap-3"
                  title={`${c.label}: ${c.count} applications, ${c.interviews} reached interview (${pct}%), ${c.offers} offers${smallSample ? " - small sample, treat with caution" : ""}`}
                >
                  <span className="w-16 text-sm font-medium shrink-0">
                    {c.label}
                  </span>
                  <div className="flex-1 h-9 bg-gray-50 rounded-lg overflow-hidden relative">
                    <div
                      className="h-full rounded-lg transition-all duration-700 flex items-center justify-end pr-2"
                      style={{
                        width: `${c.interviewRate * 100}%`,
                        backgroundColor: BAND_COLORS[c.band] || "#94a3b8",
                      }}
                    >
                      {pct > 0 ? (
                        <span className="text-xs font-bold text-gray-800">
                          {pct}%
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <span className="text-xs text-muted-foreground w-44 shrink-0">
                    {c.count} application{c.count === 1 ? "" : "s"}
                    {smallSample ? " (small sample)" : ""}
                  </span>
                </div>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground mt-4">
            Bands under 10 applications swing wildly - build volume before
            trusting a rate. &quot;No score&quot; counts applications without a
            scored tailored resume attached.
          </p>
        </>
      )}
    </div>
  );
}
