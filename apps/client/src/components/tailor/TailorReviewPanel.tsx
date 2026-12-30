/**
 * Tailoring review panel (#18): per-line diff of master profile vs
 * tailored resume with accept/dismiss toggles, truth-bounded one-click
 * fixes, a projected-score dry run, and save-through to the existing
 * PUT /resumes/:id contract. Dismissed edits revert to master content
 * in the working copy; nothing is persisted until Save is clicked.
 */
import { useMemo, useState } from "react";
import { api } from "../../services/api";
import {
  applyFix,
  applyReviewDecisions,
  buildReviewDiff,
  suggestFixes,
  SUMMARY_LINE_ID,
  type FixSuggestion,
  type ReviewLine,
  type ReviewProfile,
  type ReviewResume,
  type ReviewSections,
} from "../../pages/tailor/review";

export interface ReviewSavePatch {
  tailoredSummary: string;
  skills: ReviewSections["skills"];
  experience: ReviewSections["experience"];
  projects: ReviewSections["projects"];
}

export interface PanelResume extends ReviewResume {
  atsScore?: {
    overallScore?: number;
    breakdown?: {
      missingSkills?: Array<{ skill: string; required: boolean }>;
      weakSkills?: Array<{ skill: string }>;
    };
  };
}

const KIND_BADGES: Record<ReviewLine["kind"], string> = {
  reworded: "Rewritten",
  moved: "Moved",
  removed: "Removed by tailor",
  unchanged: "Unchanged",
};

export function TailorReviewPanel({
  profile,
  resume,
  jobId,
  onSave,
  isSaving = false,
}: {
  profile: ReviewProfile;
  resume: PanelResume;
  jobId: string;
  onSave: (patch: ReviewSavePatch) => void;
  isSaving?: boolean;
}) {
  const [decisions, setDecisions] = useState<Record<string, boolean>>({});
  const [appliedFixes, setAppliedFixes] = useState<Set<string>>(new Set());
  const [projected, setProjected] = useState<number | null>(null);
  const [projecting, setProjecting] = useState(false);
  const [projectError, setProjectError] = useState("");

  const diff = useMemo(
    () => buildReviewDiff(profile, resume),
    [profile, resume],
  );
  const fixes = useMemo(
    () =>
      suggestFixes(
        {
          missingSkills: resume.atsScore?.breakdown?.missingSkills ?? [],
          weakSkills: resume.atsScore?.breakdown?.weakSkills ?? [],
        },
        profile,
      ),
    [profile, resume],
  );

  const working = useMemo(() => {
    let sections = applyReviewDecisions(profile, resume, decisions);
    for (const fix of fixes) {
      if (appliedFixes.has(fixKey(fix))) sections = applyFix(sections, fix);
    }
    return sections;
  }, [profile, resume, decisions, fixes, appliedFixes]);

  const accepted = (id: string) => decisions[id] !== false;
  const toggle = (id: string) =>
    setDecisions((d) => ({ ...d, [id]: d[id] === false ? true : false }));

  const lineRow = (line: ReviewLine) => (
    <div
      key={line.id}
      className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 last:border-0"
    >
      <div className="min-w-0">
        <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 mr-2">
          {KIND_BADGES[line.kind]}
        </span>
        <span
          className={`text-xs ${
            accepted(line.id) ? "text-slate-700" : "text-slate-400 line-through"
          }`}
        >
          {line.label}
        </span>
      </div>
      <button
        type="button"
        aria-pressed={accepted(line.id)}
        aria-label={
          accepted(line.id)
            ? `Dismiss edit: ${line.label}`
            : `Re-accept edit: ${line.label}`
        }
        onClick={() => toggle(line.id)}
        className="text-xs px-2 py-1 rounded-lg font-semibold border shrink-0 cursor-pointer bg-slate-100 hover:bg-slate-200 text-slate-700 disabled:opacity-50"
      >
        {accepted(line.id) ? "Accepted" : "Dismissed"}
      </button>
    </div>
  );

  async function runProjection() {
    setProjecting(true);
    setProjectError("");
    try {
      const response = await api.post<{ projected: { overallScore: number } }>(
        "/resumes/projected-score",
        {
          jobId,
          tailoredSummary: working.summary,
          skills: working.skills,
          experience: working.experience,
          projects: working.projects,
        },
      );
      setProjected(response.data.projected.overallScore);
    } catch {
      setProjectError("Could not project the score. Please try again.");
    } finally {
      setProjecting(false);
    }
  }

  const storedScore = resume.atsScore?.overallScore;

  return (
    <div className="border border-primary/20 rounded-xl p-4 bg-primary/5 space-y-4">
      <div>
        <h4 className="font-semibold text-sm text-slate-800">
          Review tailored edits
        </h4>
        <p className="text-xs text-slate-500 mt-0.5">
          Dismissing an edit reverts that line to your master profile when you
          save. Nothing changes until you save.
        </p>
      </div>

      {/* Summary */}
      <div>
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Summary
          </p>
          <button
            type="button"
            aria-pressed={accepted(SUMMARY_LINE_ID)}
            aria-label={
              accepted(SUMMARY_LINE_ID)
                ? "Dismiss edit: Summary rewritten"
                : "Re-accept edit: Summary rewritten"
            }
            onClick={() => toggle(SUMMARY_LINE_ID)}
            className="text-xs px-2 py-1 rounded-lg font-semibold border shrink-0 cursor-pointer bg-slate-100 hover:bg-slate-200 text-slate-700"
          >
            {accepted(SUMMARY_LINE_ID) ? "Accepted" : "Dismissed"}
          </button>
        </div>
        <p className="text-xs text-slate-500 mt-1">
          Master: {profile.summary || "(none)"}
        </p>
        <p
          className={`text-xs mt-0.5 ${
            accepted(SUMMARY_LINE_ID)
              ? "text-slate-700"
              : "text-slate-400 line-through"
          }`}
        >
          Tailored: {resume.tailoredSummary || "(none)"}
        </p>
      </div>

      {/* Skills */}
      {diff.skills.length > 0 && (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1">
            Skills (order)
          </p>
          {diff.skills.map(lineRow)}
        </div>
      )}

      {/* Experience */}
      {diff.experience.length > 0 && (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1">
            Experience bullets
          </p>
          {diff.experience.map(lineRow)}
        </div>
      )}

      {/* Projects */}
      {diff.projects.length > 0 && (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1">
            Projects
          </p>
          {diff.projects.map(lineRow)}
        </div>
      )}

      {/* One-click fixes */}
      {fixes.length > 0 && (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1">
            Suggested fixes from your profile evidence
          </p>
          <div className="space-y-1.5">
            {fixes.map((fix) => (
              <div key={fixKey(fix)} className="flex items-center gap-2">
                {fix.kind === "no-evidence" ? (
                  <span className="text-xs text-slate-500">{fix.label}</span>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={appliedFixes.has(fixKey(fix))}
                      onClick={() =>
                        setAppliedFixes((s) => new Set(s).add(fixKey(fix)))
                      }
                      className="text-xs px-2 py-1 rounded-lg font-semibold border shrink-0 cursor-pointer bg-white border-primary/30 text-primary hover:bg-primary/5 disabled:opacity-50"
                    >
                      {appliedFixes.has(fixKey(fix)) ? "Applied" : "Apply fix"}
                    </button>
                    <span className="text-xs text-slate-600">{fix.label}</span>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Projected score + save */}
      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button
          type="button"
          onClick={() => void runProjection()}
          disabled={projecting}
          className="px-3 py-1.5 bg-white border border-primary text-primary text-xs font-semibold rounded-lg hover:bg-primary/5 cursor-pointer disabled:opacity-50"
        >
          {projecting ? "Projecting..." : "Projected score"}
        </button>
        {projected !== null && (
          <span className="text-xs text-slate-700">
            Stored: {storedScore ?? "-"}/100 ? Projected: {projected}/100
          </span>
        )}
        {projectError && (
          <span className="text-xs text-red-600">{projectError}</span>
        )}
        <button
          type="button"
          disabled={isSaving}
          onClick={() =>
            onSave({
              tailoredSummary: working.summary,
              skills: working.skills,
              experience: working.experience,
              projects: working.projects,
            })
          }
          className="px-3 py-1.5 bg-primary text-white text-xs font-semibold rounded-lg hover:bg-primary/95 cursor-pointer disabled:opacity-50 shadow-sm"
        >
          {isSaving ? "Saving..." : "Save reviewed version"}
        </button>
        <span className="text-[11px] text-slate-400 w-full">
          After saving, use Rescore to confirm the stored score matches the
          projection.
        </span>
      </div>
    </div>
  );
}

function fixKey(fix: FixSuggestion): string {
  return `${fix.skill}:${fix.kind}`;
}
