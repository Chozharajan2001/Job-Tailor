export type DiscoverSubTab = "search" | "feed" | "quality";

interface DiscoverSubTabsProps {
  globalSubTab: DiscoverSubTab;
  onChange: (tab: DiscoverSubTab) => void;
}

const TABS: Array<{ key: DiscoverSubTab; label: string }> = [
  { key: "search", label: "🔍 Search Index" },
  { key: "feed", label: "📰 Curated Feed" },
  { key: "quality", label: "📊 Quality Dashboard" },
];

/**
 * JobsPage right-column sub-tabs extraction. Presentational: active tab in,
 * tab change out. Tabs expose role=tab + aria-selected (keyboard/screen-
 * reader operable without the DnD stack).
 */
export function DiscoverSubTabs({
  globalSubTab,
  onChange,
}: DiscoverSubTabsProps) {
  return (
    <div
      role="tablist"
      aria-label="Discover sections"
      className="flex border-b border-gray-150 bg-gray-100/60 p-1 rounded-lg"
    >
      {TABS.map((t) => (
        <button
          key={t.key}
          role="tab"
          aria-selected={globalSubTab === t.key}
          onClick={() => onChange(t.key)}
          className={`flex-1 py-1.5 text-center font-semibold transition-all rounded-md cursor-pointer text-xs ${
            globalSubTab === t.key
              ? "bg-white text-primary shadow-xs font-bold"
              : "text-gray-500 hover:text-gray-700"
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
