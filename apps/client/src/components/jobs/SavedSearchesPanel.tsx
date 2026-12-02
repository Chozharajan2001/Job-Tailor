interface SavedSearchItem {
  _id: string;
  name: string;
  query?: string;
  filters?: { location?: string; workType?: string };
  alertSubscription?: { inAppEnabled?: boolean };
}

interface SavedSearchesPanelProps {
  savedSearches: SavedSearchItem[];
  onRunSearch: (search: SavedSearchItem) => void;
  onToggleAlerts: (id: string, inAppEnabled: boolean) => void;
  onDelete: (id: string) => void;
}

/**
 * JobsPage left-column saved-searches extraction. Presentational: saved
 * searches in, run/toggle/delete out. Run and delete carry accessible
 * names with the search name (same gap fixed on the sibling panels).
 */
export function SavedSearchesPanel({
  savedSearches,
  onRunSearch,
  onToggleAlerts,
  onDelete,
}: SavedSearchesPanelProps) {
  return (
    <div className="bg-white border rounded-xl p-5 shadow-sm space-y-3">
      <h3 className="font-semibold text-sm">💾 Saved Search Alerts</h3>
      {savedSearches.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          No saved search alerts found.
        </p>
      ) : (
        <div className="space-y-2 max-h-[35vh] overflow-y-auto pr-1">
          {savedSearches.map((s) => (
            <div
              key={s._id}
              className="p-2.5 border rounded-lg hover:border-gray-300 transition-colors text-xs space-y-2 bg-white"
            >
              <div className="flex justify-between items-start">
                <div>
                  <div className="font-semibold text-gray-800">{s.name}</div>
                  <div className="text-[10px] text-muted-foreground mt-0.5">
                    {s.query && `"${s.query}"`}{" "}
                    {s.filters?.location && `• ${s.filters.location}`}{" "}
                    {s.filters?.workType && `• ${s.filters.workType}`}
                  </div>
                </div>
                <button
                  onClick={() => onDelete(s._id)}
                  aria-label={`Delete ${s.name} alert`}
                  className="text-gray-400 hover:text-red-500 font-bold leading-none text-sm p-1 cursor-pointer"
                >
                  &times;
                </button>
              </div>
              <div className="flex justify-between items-center pt-1.5 border-t">
                <button
                  onClick={() => onRunSearch(s)}
                  aria-label={`Run ${s.name} search`}
                  className="text-[9px] text-primary font-bold hover:underline cursor-pointer"
                >
                  Run Search
                </button>
                <label className="flex items-center gap-1 text-[9px] text-gray-500 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={s.alertSubscription?.inAppEnabled}
                    onChange={(e) => onToggleAlerts(s._id, e.target.checked)}
                    aria-label={`Enable alerts for ${s.name}`}
                    className="w-2.5 h-2.5 rounded text-primary focus:ring-primary cursor-pointer"
                  />
                  <span>Enable Alerts</span>
                </label>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
