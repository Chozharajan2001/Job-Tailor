interface WatchItem {
  _id: string;
  type: string;
  value: string;
  isEnabled: boolean;
}

interface WatchesPanelProps {
  watches: WatchItem[];
  newWatchValue: string;
  onNewWatchValueChange: (value: string) => void;
  newWatchType: string;
  onNewWatchTypeChange: (value: string) => void;
  creating: boolean;
  onCreate: () => void;
  onToggle: (id: string, enabled: boolean) => void;
  onDelete: (id: string) => void;
}

/**
 * JobsPage left-column watches extraction. Presentational: watches in,
 * create/toggle/delete out. The delete × gains an accessible name with
 * the watch value (same gap fixed on Tracker/FilterBar/MatchAlerts).
 */
export function WatchesPanel({
  watches,
  newWatchValue,
  onNewWatchValueChange,
  newWatchType,
  onNewWatchTypeChange,
  creating,
  onCreate,
  onToggle,
  onDelete,
}: WatchesPanelProps) {
  return (
    <div className="bg-white border rounded-xl p-5 shadow-sm space-y-3">
      <h3 className="font-semibold text-sm flex items-center gap-1">
        👀 Keyword Watches
      </h3>
      <p className="text-xs text-muted-foreground">
        Monitor specific companies or titles to alert you when matching new jobs
        are indexed.
      </p>

      {/* Watch Form */}
      <div className="flex gap-2">
        <input
          type="text"
          placeholder="e.g. Google, SRE..."
          value={newWatchValue}
          onChange={(e) => onNewWatchValueChange(e.target.value)}
          aria-label="Watch value"
          className="flex-1 px-2.5 py-1.5 border rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-primary"
        />
        <select
          value={newWatchType}
          onChange={(e) => onNewWatchTypeChange(e.target.value)}
          aria-label="Watch type"
          className="border rounded-lg px-1.5 py-1.5 bg-white text-xs cursor-pointer focus:outline-none focus:ring-1 focus:ring-primary"
        >
          <option value="company">Company</option>
          <option value="title">Title</option>
        </select>
        <button
          disabled={creating || !newWatchValue.trim()}
          onClick={onCreate}
          className="px-3 py-1.5 bg-primary text-white text-xs font-semibold rounded-lg hover:bg-primary/95 disabled:opacity-50 cursor-pointer"
        >
          Add
        </button>
      </div>

      {/* Watch list */}
      {watches.length === 0 ? (
        <p className="text-[11px] text-muted-foreground pt-1">
          No watches configured yet.
        </p>
      ) : (
        <div className="space-y-1.5 max-h-[25vh] overflow-y-auto pr-1 pt-1 border-t mt-2">
          {watches.map((w) => (
            <div
              key={w._id}
              className="flex justify-between items-center p-2 border rounded-lg text-xs bg-gray-50/40"
            >
              <div className="truncate pr-2">
                <span className="font-semibold text-gray-800">{w.value}</span>
                <span className="ml-1.5 text-[9px] bg-gray-100 text-gray-500 px-1.5 py-0.2 rounded capitalize border">
                  {w.type}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="checkbox"
                  checked={w.isEnabled}
                  onChange={(e) => onToggle(w._id, e.target.checked)}
                  aria-label={`Enable ${w.value} watch`}
                  className="w-3 h-3 rounded text-primary focus:ring-primary cursor-pointer"
                />
                <button
                  onClick={() => onDelete(w._id)}
                  aria-label={`Delete ${w.value} watch`}
                  className="text-gray-400 hover:text-red-500 text-xs font-bold px-1 cursor-pointer"
                >
                  &times;
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
