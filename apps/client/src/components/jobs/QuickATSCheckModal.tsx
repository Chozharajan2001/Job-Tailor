import { Link } from "react-router-dom";
import type { UseMutationResult } from "@tanstack/react-query";

// Lifted verbatim from JobsPage (A7); still hand-rolled, converted in B6.
export function QuickATSCheckModal({
  mutation,
  onClose,
}: {
  mutation: UseMutationResult<any, unknown, string>;
  // The lifted body still calls onClose(false); the ignored argument goes
  // away when B6 replaces this overlay with the shared Modal.
  onClose: (dismissed?: boolean) => void;
}) {
  return (
    <div
      className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4"
      onClick={() => onClose(false)}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6 border-b flex justify-between items-center bg-gray-50">
          <h2 className="text-lg font-bold flex items-center gap-2">
            🔍 Quick ATS Match Check
          </h2>
          <button
            onClick={() => onClose(false)}
            className="text-gray-400 hover:text-gray-600 text-xl font-bold leading-none"
          >
            &times;
          </button>
        </div>

        <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
          {mutation.isPending ? (
            <div className="py-12 flex flex-col items-center justify-center space-y-3">
              <div className="animate-spin w-8 h-8 border-3 border-primary border-t-transparent rounded-full" />
              <p className="text-sm text-muted-foreground">
                Running semantic matcher and check gaps...
              </p>
            </div>
          ) : mutation.isError ? (
            <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-800 text-sm space-y-3">
              <p className="font-semibold">Match Check Failed</p>
              <p className="text-xs text-red-700">
                {(mutation.error as any)?.response?.data?.error?.message ||
                  (mutation.error as any)?.message ||
                  "Make sure you have uploaded a resume or completed your profile."}
              </p>
              <div className="pt-2">
                <Link
                  to="/profile"
                  onClick={() => onClose(false)}
                  className="px-4 py-2 bg-red-600 text-white text-xs font-semibold rounded-lg hover:bg-red-700 transition-colors inline-block"
                >
                  Go to Profile Setup →
                </Link>
              </div>
            </div>
          ) : mutation.data ? (
            <div className="space-y-4">
              {/* Score Gauge */}
              <div className="flex items-center gap-6 p-4 bg-gray-50 rounded-xl border">
                <div className="relative w-20 h-20 rounded-full flex items-center justify-center bg-white shadow-sm border border-gray-100 shrink-0">
                  <svg
                    className="absolute inset-0 w-full h-full -rotate-90"
                    viewBox="0 0 36 36"
                  >
                    <path
                      d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                      fill="none"
                      stroke="#e5e7eb"
                      strokeWidth="3"
                    />
                    <path
                      d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                      fill="none"
                      stroke={
                        mutation.data.atsScore.overallScore >= 75
                          ? "#22c55e"
                          : mutation.data.atsScore.overallScore >= 50
                            ? "#f59e0b"
                            : "#ef4444"
                      }
                      strokeWidth="3"
                      strokeDasharray={`${mutation.data.atsScore.overallScore}, 100`}
                      strokeLinecap="round"
                    />
                  </svg>
                  <span className="text-xl font-black">
                    {mutation.data.atsScore.overallScore}
                  </span>
                </div>
                <div className="flex-1 space-y-1">
                  <h4 className="font-semibold text-sm text-gray-900">
                    Score Check Completed
                  </h4>
                  <p className="text-xs text-muted-foreground">
                    {mutation.data.message}
                  </p>
                  <p className="text-xs font-semibold text-primary mt-1">
                    Resume: {mutation.data.resumeVersionLabel}
                  </p>
                </div>
              </div>

              {/* Skills lists */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                  Skill Gap Analysis
                </h4>

                {mutation.data.atsScore.breakdown.missingSkills.length > 0 ? (
                  <div className="space-y-1.5">
                    {mutation.data.atsScore.breakdown.missingSkills.map(
                      (ms: any) => (
                        <div
                          key={ms.skill}
                          className="flex gap-2 items-start text-xs bg-red-50/50 p-2 border border-red-100/50 rounded-lg"
                        >
                          <span className="font-semibold text-red-700">
                            {ms.skill}
                          </span>
                          {ms.required && (
                            <span className="text-[9px] bg-red-100 text-red-600 px-1 rounded font-bold uppercase shrink-0">
                              Required
                            </span>
                          )}
                          <span className="text-gray-500 flex-1">
                            {ms.suggestion}
                          </span>
                        </div>
                      ),
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-green-700 bg-green-50 p-3 rounded-lg border border-green-200">
                    🎉 Zero missing skills! Your resume matches the job
                    requirements perfectly.
                  </p>
                )}
              </div>

              {/* Actions */}
              <div className="pt-3 flex justify-between gap-3 border-t">
                <button
                  onClick={() => onClose(false)}
                  className="px-4 py-2 border rounded-lg text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
                >
                  Close
                </button>
                <Link
                  to="/tailor"
                  onClick={() => onClose(false)}
                  className="px-5 py-2.5 bg-primary text-white text-xs font-bold rounded-lg hover:opacity-95 shadow-sm inline-flex items-center gap-1"
                >
                  🪄 Go Generate Tailored Version
                </Link>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
