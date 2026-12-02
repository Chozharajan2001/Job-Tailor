export type WorkspaceTab = "tracker" | "global";

interface WorkspaceTabsProps {
  activeTab: WorkspaceTab;
  trackerCount: number;
  onChange: (tab: WorkspaceTab) => void;
}

/**
 * JobsPage top-level workspace switch. Presentational: active tab in,
 * switch out. Exposes tablist/tab roles with aria-selected (same
 * operability upgrade as DiscoverSubTabs).
 */
export function WorkspaceTabs({
  activeTab,
  trackerCount,
  onChange,
}: WorkspaceTabsProps) {
  return (
    <div
      role="tablist"
      aria-label="Workspace"
      className="flex border-b border-gray-200 bg-gray-50/50 p-1.5 rounded-xl"
    >
      <button
        role="tab"
        aria-selected={activeTab === "tracker"}
        onClick={() => onChange("tracker")}
        className={`flex-1 py-2.5 text-center font-bold transition-all rounded-lg cursor-pointer text-sm ${
          activeTab === "tracker"
            ? "bg-white text-primary shadow-sm"
            : "text-gray-500 hover:text-gray-700"
        }`}
      >
        🗂️ My Tracker ({trackerCount})
      </button>
      <button
        role="tab"
        aria-selected={activeTab === "global"}
        onClick={() => onChange("global")}
        className={`flex-1 py-2.5 text-center font-bold transition-all rounded-lg cursor-pointer text-sm ${
          activeTab === "global"
            ? "bg-white text-primary shadow-sm"
            : "text-gray-500 hover:text-gray-700"
        }`}
      >
        🔍 Global Job Search
      </button>
    </div>
  );
}
