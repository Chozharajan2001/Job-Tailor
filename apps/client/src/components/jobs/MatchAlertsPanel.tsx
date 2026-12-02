interface AlertJob {
  jobTitle?: string;
  companyName?: string;
  location?: string;
  workType?: string;
}

interface AlertItem {
  _id: string;
  canonicalJobId?: AlertJob & { _id?: string };
}

interface MatchAlertsPanelProps {
  alerts: AlertItem[];
  dismissingAll: boolean;
  onDismissAll: () => void;
  onView: (job: AlertJob) => void;
  onDismiss: (alertId: string) => void;
  onImport: (job: AlertJob, alertId: string) => void;
}

/**
 * JobsPage left-column inbox extraction. Presentational: alerts in,
 * View/Dismiss/Import/Dismiss-all out. Action buttons carry accessible
 * names (same gap fixed on Tracker/TrackerFilterBar).
 */
export function MatchAlertsPanel({
  alerts,
  dismissingAll,
  onDismissAll,
  onView,
  onDismiss,
  onImport,
}: MatchAlertsPanelProps) {
  return (
    <div className="bg-white border rounded-xl p-5 shadow-sm space-y-3">
      <div className="flex justify-between items-center">
        <h3 className="font-semibold text-sm flex items-center gap-1">
          🔔 Match Alerts
        </h3>
        {alerts.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              onClick={onDismissAll}
              disabled={dismissingAll}
              className="text-[10px] text-primary hover:underline font-semibold cursor-pointer disabled:opacity-50"
            >
              Dismiss All
            </button>
            <span className="text-[10px] bg-red-100 text-red-700 px-1.5 py-0.5 rounded-full font-bold">
              {alerts.length} new
            </span>
          </div>
        )}
      </div>
      {alerts.length === 0 ? (
        <p className="text-xs text-muted-foreground">No new job matches.</p>
      ) : (
        <div className="space-y-2 max-h-[30vh] overflow-y-auto pr-1">
          {alerts.map((a) => (
            <div
              key={a._id}
              className="p-2.5 border rounded-lg hover:border-gray-300 transition-colors text-xs space-y-2 bg-red-50/20"
            >
              <div>
                <div className="font-bold text-gray-900 truncate">
                  {a.canonicalJobId?.jobTitle}
                </div>
                <div className="text-[10px] text-primary font-semibold">
                  {a.canonicalJobId?.companyName}
                </div>
                <div className="text-[9px] text-muted-foreground mt-0.5">
                  {a.canonicalJobId?.location} • {a.canonicalJobId?.workType}
                </div>
              </div>
              <div className="flex justify-between items-center pt-1.5 border-t">
                <button
                  onClick={() => a.canonicalJobId && onView(a.canonicalJobId)}
                  aria-label={`View ${a.canonicalJobId?.jobTitle ?? "job"}`}
                  className="text-[9px] text-gray-600 hover:text-gray-900 font-semibold cursor-pointer"
                >
                  View
                </button>
                <div className="flex gap-2">
                  <button
                    onClick={() => onDismiss(a._id)}
                    aria-label={`Dismiss ${a.canonicalJobId?.jobTitle ?? "alert"}`}
                    className="text-[9px] text-gray-400 hover:text-gray-600 cursor-pointer"
                  >
                    Dismiss
                  </button>
                  <button
                    onClick={() =>
                      a.canonicalJobId && onImport(a.canonicalJobId, a._id)
                    }
                    aria-label={`Import ${a.canonicalJobId?.jobTitle ?? "job"} to tracker`}
                    className="text-[9px] text-green-700 hover:text-green-900 font-bold cursor-pointer"
                  >
                    Import
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
