/**
 * Parsability badge + re-check control (#9).
 *
 * Renders the stored result of the real-ATS parsability check (the
 * exported PDF parsed back through a text extractor): a green
 * "Verified parsable" when every section/skill survived, the specific
 * issues when not, and a "not checked" state with a run button before
 * the first check. `compact` renders only the small header pill and
 * nothing at all before the first check.
 */
export interface ParsabilityInfo {
  verified: boolean;
  checkedAt?: string;
  sectionsFound?: string[];
  sectionsMissing?: string[];
  skillsFound?: number;
  skillsTotal?: number;
  issues?: string[];
}

export function ParsabilityBadge({
  parsability,
  onCheck,
  isChecking = false,
  compact = false,
}: {
  parsability?: ParsabilityInfo;
  onCheck?: () => void;
  isChecking?: boolean;
  compact?: boolean;
}) {
  const checked = Boolean(parsability?.checkedAt);

  if (compact) {
    if (!checked) return null;
    return parsability!.verified ? (
      <span
        className="px-2 py-1 rounded-lg text-xs font-semibold border text-green-700 bg-green-50 border-green-200"
        title="Exported PDF verified machine-parsable"
      >
        {"\u2713"} Parsable
      </span>
    ) : (
      <span
        className="px-2 py-1 rounded-lg text-xs font-semibold border text-amber-700 bg-amber-50 border-amber-200"
        title="Exported PDF has parsability issues - see expanded card"
      >
        Parsability issues
      </span>
    );
  }

  const issues = parsability?.issues || [];
  return (
    <div className="text-xs border border-slate-200 rounded-lg p-3 bg-slate-50 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-slate-700">
          ATS parsability (parsed-back PDF)
        </span>
        {onCheck ? (
          <button
            onClick={onCheck}
            disabled={isChecking}
            className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs rounded-lg font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            {isChecking
              ? "Checking..."
              : checked
                ? "Re-check"
                : "Verify parsable"}
          </button>
        ) : null}
      </div>
      {!checked ? (
        <p className="text-slate-500">
          Not checked yet - generate the PDF and parse it back the way a real
          ATS would.
        </p>
      ) : parsability!.verified ? (
        <div className="space-y-1">
          <span className="inline-block px-2 py-1 rounded-lg font-semibold border text-green-700 bg-green-50 border-green-200">
            {"\u2713"} Verified parsable
          </span>
          {parsability!.skillsTotal ? (
            <p className="text-slate-600">
              Skills surviving extraction: {parsability!.skillsFound ?? 0}/
              {parsability!.skillsTotal}
            </p>
          ) : null}
        </div>
      ) : (
        <div className="space-y-1">
          <span className="inline-block px-2 py-1 rounded-lg font-semibold border text-amber-700 bg-amber-50 border-amber-200">
            Parsability issues found ({issues.length})
          </span>
          <ul className="list-disc pl-4 text-slate-600 space-y-0.5">
            {issues.map((issue, i) => (
              <li key={i}>{issue}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
