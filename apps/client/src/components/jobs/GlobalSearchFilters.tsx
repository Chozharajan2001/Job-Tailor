interface GlobalSearchFiltersProps {
  globalSearchInput: string;
  onSearchInputChange: (value: string) => void;
  globalLocationInput: string;
  onLocationChange: (value: string) => void;
  globalWorkType: string;
  onWorkTypeChange: (value: string) => void;
  globalEmploymentType: string;
  onEmploymentTypeChange: (value: string) => void;
  globalSalaryMin: string;
  onSalaryMinChange: (value: string) => void;
  globalSortBy: string;
  onSortByChange: (value: string) => void;
  globalHideGhosts: boolean;
  onHideGhostsChange: (value: boolean) => void;
  showSaveSearch: boolean;
  onSaveSearch: () => void;
  onSearch: () => void;
}

/**
 * JobsPage global-search filter bar extraction. Presentational: every
 * filter value in, every change plus submit/save out.
 */
export function GlobalSearchFilters({
  globalSearchInput,
  onSearchInputChange,
  globalLocationInput,
  onLocationChange,
  globalWorkType,
  onWorkTypeChange,
  globalEmploymentType,
  onEmploymentTypeChange,
  globalSalaryMin,
  onSalaryMinChange,
  globalSortBy,
  onSortByChange,
  globalHideGhosts,
  onHideGhostsChange,
  showSaveSearch,
  onSaveSearch,
  onSearch,
}: GlobalSearchFiltersProps) {
  return (
    <div className="bg-white border rounded-xl p-4 shadow-sm space-y-3">
      <div className="flex flex-col md:flex-row gap-2">
        <input
          type="text"
          placeholder="Search by keywords, title, skills..."
          value={globalSearchInput}
          onChange={(e) => onSearchInputChange(e.target.value)}
          aria-label="Search by keywords, title, skills"
          className="flex-1 px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-primary"
        />
        <input
          type="text"
          placeholder="Location"
          value={globalLocationInput}
          onChange={(e) => onLocationChange(e.target.value)}
          aria-label="Location filter"
          className="w-full md:w-48 px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-primary"
        />
        <button
          onClick={onSearch}
          className="px-5 py-2 bg-primary text-white font-semibold rounded-lg hover:bg-primary/95 text-sm cursor-pointer"
        >
          Search
        </button>
      </div>
      <div className="flex justify-between items-center pt-2 border-t text-xs">
        <div className="flex gap-3">
          <label className="flex items-center gap-1">
            <span>Work Type:</span>
            <select
              value={globalWorkType}
              onChange={(e) => onWorkTypeChange(e.target.value)}
              aria-label="Work type"
              className="border rounded px-1.5 py-0.5 bg-white cursor-pointer text-[11px]"
            >
              <option value="all">All</option>
              <option value="remote">Remote</option>
              <option value="hybrid">Hybrid</option>
              <option value="onsite">On-site</option>
            </select>
          </label>
          <label className="flex items-center gap-1">
            <span>Job Type:</span>
            <select
              value={globalEmploymentType}
              onChange={(e) => onEmploymentTypeChange(e.target.value)}
              aria-label="Job type"
              className="border rounded px-1.5 py-0.5 bg-white cursor-pointer text-[11px]"
            >
              <option value="all">All Types</option>
              <option value="full-time">Full-time</option>
              <option value="part-time">Part-time</option>
              <option value="contract">Contract</option>
              <option value="internship">Internship</option>
            </select>
          </label>
          <label className="flex items-center gap-1">
            <span>Min Salary ($):</span>
            <input
              type="number"
              placeholder="Min pay"
              value={globalSalaryMin}
              onChange={(e) => onSalaryMinChange(e.target.value)}
              aria-label="Minimum salary"
              className="border rounded px-1.5 py-0.5 bg-white text-[11px] w-20 focus:outline-none"
            />
          </label>
          <label className="flex items-center gap-1">
            <span>Sort By:</span>
            <select
              value={globalSortBy}
              onChange={(e) => onSortByChange(e.target.value)}
              aria-label="Sort by"
              className="border rounded px-1.5 py-0.5 bg-white cursor-pointer text-[11px]"
            >
              <option value="relevance">Relevance</option>
              <option value="date">Date Posted</option>
            </select>
          </label>
          <label className="flex items-center gap-1 cursor-pointer">
            <input
              type="checkbox"
              checked={globalHideGhosts}
              onChange={(e) => onHideGhostsChange(e.target.checked)}
              aria-label="Hide likely stale"
              className="accent-amber-600"
            />
            <span>Hide likely stale</span>
          </label>
        </div>
        {showSaveSearch && (
          <button
            onClick={onSaveSearch}
            className="text-primary font-semibold hover:underline cursor-pointer"
          >
            💾 Save Search Alert
          </button>
        )}
      </div>
    </div>
  );
}
