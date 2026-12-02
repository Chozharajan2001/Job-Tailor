/**
 * AnalyticsPage skills extraction (AWKWARD #6: charts lack context).
 * Same bars as the inline versions, plus benchmark tooltips: every skill
 * row names its match count and what it means (top strength vs solid
 * signal), every gap row names its JD count and learning priority.
 */

type SkillItem = string | { skill: string; count: number };

function normalize(item: SkillItem): { name: string; count: number } {
  return typeof item === "string"
    ? { name: item, count: 1 }
    : { name: item.skill, count: item.count };
}

export function TopSkillsPanel({ skills }: { skills: SkillItem[] }) {
  return (
    <div className="bg-white rounded-xl border p-6 shadow-sm">
      <h2 className="font-semibold mb-4 flex items-center gap-2">
        <span className="w-2 h-2 rounded-full bg-green-500"></span> Top Matching
        Skills
      </h2>
      {skills && skills.length > 0 ? (
        <div className="space-y-2.5">
          {(() => {
            const normalized = skills.map(normalize);
            const maxSkillCount = Math.max(
              ...normalized.map((s) => s.count),
              1,
            );
            return normalized.map((item) => {
              const pct =
                maxSkillCount > 0
                  ? Math.max(15, (item.count / maxSkillCount) * 100)
                  : 0;
              const isTop = item.count === maxSkillCount;
              return (
                <div
                  key={item.name}
                  className="flex items-center gap-3"
                  title={`${item.name}: ${item.count} ${item.count === 1 ? "match" : "matches"} — ${isTop ? "top strength; keep featuring it on every tailored resume" : "solid signal; keep it visible in your skills section"}`}
                >
                  <span
                    className="w-24 text-sm font-medium truncate text-gray-700"
                    title={item.name}
                  >
                    {item.name}
                  </span>
                  <div className="flex-1 h-6 bg-gray-100 rounded-full overflow-hidden relative">
                    <div
                      className="h-full bg-gradient-to-r from-green-400 to-green-600 rounded-full transition-all"
                      style={{ width: `${pct}%` }}
                    />
                    <span className="absolute inset-y-0 right-3 flex items-center text-[10px] font-bold text-gray-700">
                      {item.count} {item.count === 1 ? "match" : "matches"}
                    </span>
                  </div>
                </div>
              );
            });
          })()}
        </div>
      ) : (
        <p className="text-center text-sm text-muted-foreground py-8">
          Generate resumes to see skill matching data.
        </p>
      )}
    </div>
  );
}

export function SkillGapsPanel({ gaps }: { gaps: SkillItem[] }) {
  return (
    <div className="bg-white rounded-xl border p-6 shadow-sm">
      <h2 className="font-semibold mb-4 flex items-center gap-2">
        <span className="w-2 h-2 rounded-full bg-red-500"></span> Common Skill
        Gaps
      </h2>
      {gaps && gaps.length > 0 ? (
        <div className="space-y-2.5">
          {(() => {
            const normalized = gaps.map(normalize);
            const maxGapCount = Math.max(...normalized.map((g) => g.count), 1);
            return normalized.map((item) => {
              const pct =
                maxGapCount > 0
                  ? Math.max(15, (item.count / maxGapCount) * 100)
                  : 0;
              return (
                <div
                  key={item.name}
                  className="flex items-center gap-3"
                  title={`${item.name}: missing in ${item.count} ${item.count === 1 ? "JD" : "JDs"} — learning priority; closing it lifts ATS scores across applications`}
                >
                  <span
                    className="w-24 text-sm font-medium truncate text-red-700"
                    title={item.name}
                  >
                    {item.name}
                  </span>
                  <div className="flex-1 h-6 bg-red-50 rounded-full overflow-hidden relative">
                    <div
                      className="h-full bg-gradient-to-r from-orange-400 to-red-500 rounded-full transition-all"
                      style={{ width: `${pct}%` }}
                    />
                    <span className="absolute inset-y-0 right-3 flex items-center text-[10px] font-bold text-red-950">
                      Missing in {item.count} {item.count === 1 ? "JD" : "JDs"}
                    </span>
                  </div>
                </div>
              );
            });
          })()}
        </div>
      ) : (
        <p className="text-center text-sm text-muted-foreground py-8">
          No gaps detected — your profile covers most JDs!
        </p>
      )}
    </div>
  );
}
