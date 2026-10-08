import { Link } from "react-router-dom";
import { Check, FileText } from "lucide-react";
import { focusColor, IJob, IResume } from "../../pages/jobs/jobs-shared";

export function JobDetailPanel({
  job,
  isParsing,
  onParse,
  onCreateApplication,
  onQuickATSCheck,
  resumes = [],
  onAttachResume,
  isAttaching = false,
}: {
  job: IJob;
  isParsing: boolean;
  onParse: () => void;
  onCreateApplication: () => void;
  onQuickATSCheck: () => void;
  resumes?: IResume[];
  onAttachResume: (resumeId: string) => void;
  isAttaching?: boolean;
}) {
  if (!job.parsedJD) {
    return (
      <div className="border rounded-xl p-8 space-y-6">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-xl font-bold">{job.jobTitle}</h2>
            <p className="text-lg text-primary font-medium">
              {job.companyName}
            </p>
            <div className="flex gap-2 mt-2">
              <span className="text-sm px-2 py-0.5 rounded-full bg-gray-100">
                {job.location}
              </span>
              <span className="text-sm px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                {job.employmentType} · {job.workType}
              </span>
            </div>
          </div>
        </div>

        {/* Raw JD Text */}
        <div>
          <h3 className="font-semibold mb-2">Raw Job Description</h3>
          <pre className="bg-gray-50 p-4 rounded-lg text-sm whitespace-pre-wrap max-h-80 overflow-y-auto border">
            {job.jdRawText}
          </pre>
        </div>

        {/* Parse Button */}
        <button
          onClick={onParse}
          disabled={isParsing}
          className="w-full py-3 bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-medium rounded-lg hover:from-purple-700 hover:to-indigo-700 transition-colors disabled:opacity-50 cursor-pointer"
        >
          {isParsing
            ? "🔄 Parsing with AI..."
            : "✨ Parse JD with AI — Extract Skills & Requirements"}
        </button>
      </div>
    );
  }

  const jd = job.parsedJD;

  return (
    <div className="border rounded-xl p-6 space-y-6 overflow-y-auto max-h-[calc(100vh-10rem)]">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-xl font-bold">{job.jobTitle}</h2>
          <p className="text-lg text-primary font-medium">{job.companyName}</p>
          <div className="flex gap-2 mt-1 flex-wrap">
            <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100">
              {job.location}
            </span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
              {jd.seniorityLevel} level
            </span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-green-50 text-green-700">
              {jd.tone} tone
            </span>
          </div>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button
            onClick={onQuickATSCheck}
            className="px-4 py-2 bg-purple-600 text-white text-sm rounded-lg hover:bg-purple-700 transition-colors cursor-pointer"
          >
            🔍 Check ATS Score
          </button>
          <button
            onClick={onCreateApplication}
            className="px-4 py-2 bg-green-600 text-white text-sm rounded-lg hover:bg-green-700 transition-colors cursor-pointer"
          >
            📝 Create Application
          </button>
          <Link
            to="/tailor"
            className="px-4 py-2 bg-primary text-white text-sm rounded-lg hover:bg-primary/90 transition-colors"
          >
            Tailor Resume →
          </Link>
        </div>
      </div>

      {/* Attach Resume Selector */}
      <div className="flex items-center gap-2 bg-slate-50 border p-3 rounded-lg flex-wrap justify-between">
        <div className="flex items-center gap-1.5 text-xs text-slate-650 font-medium">
          <FileText className="w-4 h-4 text-primary" />
          {job.attachedResumeId ? (
            <span>
              Attached Resume:{" "}
              <strong className="text-slate-800">
                {resumes.find((r) => r._id === job.attachedResumeId)
                  ?.versionLabel || "Linked Resume"}
              </strong>
            </span>
          ) : (
            <span className="text-slate-500">
              No custom resume attached yet
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <select
            value={job.attachedResumeId || ""}
            onChange={(e) => {
              if (e.target.value) {
                onAttachResume(e.target.value);
              }
            }}
            disabled={isAttaching}
            className="text-xs bg-white border border-slate-200 rounded px-2.5 py-1 outline-none text-slate-700 focus:border-primary cursor-pointer"
          >
            <option value="">-- Link Resume --</option>
            {resumes.map((r) => (
              <option key={r._id} value={r._id}>
                {r.versionLabel}{" "}
                {r.atsScore ? `(${r.atsScore.overallScore} ATS)` : ""}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Summary */}
      <section>
        <h3 className="font-semibold text-sm uppercase tracking-wide text-muted-foreground mb-2">
          Summary
        </h3>
        <p className="text-sm leading-relaxed bg-blue-50/50 p-3 rounded-lg border border-blue-100">
          {jd.summary}
        </p>
      </section>

      {/* Focus Weights Bar */}
      <section>
        <h3 className="font-semibold text-sm uppercase tracking-wide text-muted-foreground mb-3">
          Focus Distribution
        </h3>
        <div className="space-y-2">
          {(Object.entries(jd.focusWeights) as [string, number][]).map(
            ([key, value]) => (
              <div key={key} className="flex items-center gap-3">
                <span className="w-16 text-sm capitalize text-right">
                  {key}
                </span>
                <div className="flex-1 h-6 bg-gray-100 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.max(value, 5)}%`,
                      backgroundColor: focusColor(key),
                    }}
                  />
                </div>
                <span className="w-10 text-sm font-mono text-right">
                  {value}%
                </span>
              </div>
            ),
          )}
        </div>
      </section>

      {/* Skills Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section>
          <h3 className="font-semibold text-sm uppercase tracking-wide text-red-600 mb-2">
            Required Skills ({jd.requiredSkills.length})
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {jd.requiredSkills.map((skill) => (
              <span
                key={skill}
                className="px-2.5 py-1 bg-red-50 text-red-700 text-sm rounded-md border border-red-200 font-medium"
              >
                {skill}
              </span>
            ))}
          </div>
        </section>
        <section>
          <h3 className="font-semibold text-sm uppercase tracking-wide text-blue-600 mb-2">
            Preferred Skills ({jd.preferredSkills.length})
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {jd.preferredSkills.map((skill) => (
              <span
                key={skill}
                className="px-2.5 py-1 bg-blue-50 text-blue-700 text-sm rounded-md border border-blue-200"
              >
                {skill}
              </span>
            ))}
          </div>
        </section>
      </div>

      {/* Responsibilities & Qualifications */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {jd.responsibilities.length > 0 && (
          <section>
            <h3 className="font-semibold text-sm uppercase tracking-wide text-muted-foreground mb-2">
              Responsibilities
            </h3>
            <ul className="space-y-1.5">
              {jd.responsibilities.map((r, i) => (
                <li key={i} className="text-sm flex items-start gap-2">
                  <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-primary shrink-0" />
                  {r}
                </li>
              ))}
            </ul>
          </section>
        )}
        {jd.qualifications.length > 0 && (
          <section>
            <h3 className="font-semibold text-sm uppercase tracking-wide text-muted-foreground mb-2">
              Qualifications
            </h3>
            <ul className="space-y-1.5">
              {jd.qualifications.map((q, i) => (
                <li key={i} className="text-sm flex items-start gap-2">
                  <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-green-500 shrink-0" />
                  {q}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {/* Apply Button */}
      <button
        onClick={onCreateApplication}
        className="w-full py-3 bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-medium rounded-lg hover:from-purple-700 hover:to-indigo-700 transition-colors cursor-pointer"
      >
        Apply to this Job
      </button>
    </div>
  );
}
