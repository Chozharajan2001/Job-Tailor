import { Modal } from "../ui/Modal";
import { GhostChip } from "../GhostChip";
import { sanitizeUrl } from "../../lib/sanitizeUrl";

interface SearchJob {
  _id: string;
  jobTitle: string;
  companyName: string;
  location?: string;
  workType?: string;
  employmentType?: string;
  description?: string;
  sourceUrl?: string;
  ghostRisk?: number;
  ghostReasons?: string[];
  userGhostVerdict?: "real" | "ghost";
}

interface SearchJobDetailModalProps {
  job: SearchJob;
  reporting: boolean;
  importing: boolean;
  onClose: () => void;
  onStillHiring: (jobId: string) => void;
  onReportDead: (jobId: string) => void;
  onReportSpam: (jobId: string) => void;
  onImport: (job: SearchJob) => void;
}

/**
 * JobsPage canonical-job detail modal extraction. Presentational: job in,
 * close/dispute/report/import out. Close + actions carry accessible names.
 */
export function SearchJobDetailModal({
  job,
  reporting,
  importing,
  onClose,
  onStillHiring,
  onReportDead,
  onReportSpam,
  onImport,
}: SearchJobDetailModalProps) {
  return (
    <Modal
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={job.jobTitle}
      titleSrOnly
      showClose={false}
      contentClassName="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] overflow-hidden flex flex-col"
    >
      <div className="p-5 border-b flex justify-between items-center bg-gray-50">
        <div>
          <p className="font-bold text-lg text-gray-900">{job.jobTitle}</p>
          <p className="text-sm font-semibold text-primary mt-0.5">
            {job.companyName}
          </p>
        </div>
        <button
          onClick={onClose}
          aria-label="Close details"
          className="text-gray-400 hover:text-gray-600 text-xl font-bold leading-none"
        >
          &times;
        </button>
      </div>
      <div className="p-6 overflow-y-auto flex-1 space-y-4">
        <div className="flex gap-2 flex-wrap text-xs">
          <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-600">
            Location: {job.location}
          </span>
          <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700">
            Work Type: {job.workType}
          </span>
          {job.employmentType && (
            <span className="px-2 py-0.5 rounded bg-purple-50 text-purple-700">
              Type: {job.employmentType}
            </span>
          )}
          <GhostChip
            risk={job.ghostRisk}
            reasons={job.ghostReasons ?? []}
            verdict={job.userGhostVerdict}
            onStillHiring={() => onStillHiring(String(job._id))}
          />
          {job.sourceUrl && (
            <a
              href={sanitizeUrl(job.sourceUrl)}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2 py-0.5 rounded bg-green-50 text-green-700 hover:underline"
            >
              Source Link ↗
            </a>
          )}
        </div>
        <div className="space-y-2">
          <h4 className="font-semibold text-xs uppercase tracking-wide text-muted-foreground">
            Job Description
          </h4>
          <div className="text-xs text-gray-700 whitespace-pre-wrap leading-relaxed bg-gray-50 p-4 rounded-lg border max-h-[50vh] overflow-y-auto">
            {job.description}
          </div>
        </div>
      </div>
      <div className="p-4 border-t flex justify-between items-center bg-gray-50">
        <div className="flex gap-2">
          <button
            disabled={reporting}
            onClick={() => onReportDead(String(job._id))}
            className="px-2.5 py-1.5 border border-amber-200 hover:bg-amber-50 text-amber-700 rounded text-[10px] font-semibold flex items-center gap-1 cursor-pointer bg-white"
          >
            ⚠️ Report Dead Link
          </button>
          <button
            disabled={reporting}
            onClick={() => onReportSpam(String(job._id))}
            className="px-2.5 py-1.5 border border-red-200 hover:bg-red-50 text-red-700 rounded text-[10px] font-semibold flex items-center gap-1 cursor-pointer bg-white"
          >
            🚫 Report Spam
          </button>
        </div>
        <div className="flex gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 border rounded-lg text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer bg-white"
          >
            Close
          </button>
          <button
            disabled={importing}
            onClick={() => onImport(job)}
            aria-label={`Import ${job.jobTitle} to tracker`}
            className="px-5 py-2 bg-green-600 hover:bg-green-700 text-white text-xs font-bold rounded-lg cursor-pointer"
          >
            {importing ? "Importing..." : "Import to Tracker"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
