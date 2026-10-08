import { useState } from "react";
import { IJob, IResume } from "../../pages/jobs/jobs-shared";

export function CreateApplicationFromJobModal({
  job,
  resumes,
  onSubmit,
  isLoading,
  onClose,
}: {
  job: IJob;
  resumes: IResume[];
  onSubmit: (data: { resumeId?: string; status?: string }) => void;
  isLoading: boolean;
  onClose: () => void;
}) {
  const [selectedResumeId, setSelectedResumeId] = useState<string>("");
  const [status, setStatus] = useState<string>("applied");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSubmit({
      resumeId: selectedResumeId || undefined,
      status,
    });
  }

  return (
    <div
      className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="p-6 border-b">
          <h2 className="text-xl font-bold">Create Application</h2>
          <p className="text-sm text-muted-foreground mt-1">
            {job.jobTitle} at {job.companyName}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Resume Selection */}
          <div>
            <label className="block text-sm font-medium mb-2">
              Select Resume (Optional)
            </label>
            {resumes.length === 0 ? (
              <div className="p-4 bg-yellow-50 border border-yellow-200 rounded-lg text-sm">
                <p className="text-yellow-800">No resumes found. You can:</p>
                <ul className="list-disc list-inside mt-2 space-y-1 text-yellow-700">
                  <li>Create a tailored resume first</li>
                  <li>Or submit without a resume and add one later</li>
                </ul>
              </div>
            ) : (
              <>
                <select
                  value={selectedResumeId}
                  onChange={(e) => setSelectedResumeId(e.target.value)}
                  className="w-full px-4 py-2.5 border rounded-lg text-sm"
                >
                  <option value="">-- No resume (add later) --</option>
                  {resumes.map((resume) => (
                    <option key={resume._id} value={resume._id}>
                      {resume.versionLabel}{" "}
                      {resume.atsScore
                        ? `(ATS: ${resume.atsScore.overallScore})`
                        : ""}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-muted-foreground mt-1">
                  💡 Tip: Use a tailored resume for better tracking
                </p>
              </>
            )}
          </div>

          {/* Status Selection */}
          <div>
            <label className="block text-sm font-medium mb-2">
              Application Status
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full px-4 py-2.5 border rounded-lg text-sm"
            >
              <option value="saved">Saved (not applied yet)</option>
              <option value="applied">Applied</option>
              <option value="screening">Screening</option>
              <option value="interview">Interview</option>
              <option value="offer">Offer</option>
            </select>
          </div>

          {/* Actions */}
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="px-6 py-2.5 bg-green-600 text-white text-sm rounded-lg hover:bg-green-700 disabled:opacity-50 cursor-pointer"
            >
              {isLoading ? "Creating..." : "✓ Create Application"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
