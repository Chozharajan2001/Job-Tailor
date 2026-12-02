import { TrackerFilterBar } from "./TrackerFilterBar";
import { TrackerJobList } from "./TrackerJobList";
import { TrackerDetailPane } from "./TrackerDetailPane";
import type { ComponentProps } from "react";

type FilterProps = ComponentProps<typeof TrackerFilterBar>;
type ListProps = ComponentProps<typeof TrackerJobList>;
type DetailProps = ComponentProps<typeof TrackerDetailPane>;

interface TrackerWorkspaceProps {
  searchQuery: FilterProps["searchQuery"];
  onSearchChange: FilterProps["onSearchChange"];
  onClearSearch: FilterProps["onClearSearch"];
  statusFilter: FilterProps["statusFilter"];
  onStatusChange: FilterProps["onStatusChange"];
  workTypeFilter: FilterProps["workTypeFilter"];
  onWorkTypeChange: FilterProps["onWorkTypeChange"];
  sortBy: FilterProps["sortBy"];
  onSortChange: FilterProps["onSortChange"];
  isLoading: ListProps["isLoading"];
  jobs: ListProps["jobs"];
  sortedJobs: ListProps["sortedJobs"];
  selectedJobId: ListProps["selectedJobId"];
  onSelectJob: ListProps["onSelect"];
  onAddFirst: ListProps["onAddFirst"];
  onClearFilters: ListProps["onClearFilters"];
  selectedJob: DetailProps["selectedJob"];
  parsing: DetailProps["parsing"];
  attaching: DetailProps["attaching"];
  resumes: DetailProps["resumes"];
  onParse: DetailProps["onParse"];
  onCreateApplication: DetailProps["onCreateApplication"];
  onQuickATSCheck: DetailProps["onQuickATSCheck"];
  onAttachResume: DetailProps["onAttachResume"];
}

/**
 * JobsPage tracker-tab assembly. Presentational composition of the three
 * already-extracted tracker pieces (filters + list + detail). State and
 * mutations stay in the page; this owns only the tab's layout shell.
 */
export function TrackerWorkspace({
  searchQuery,
  onSearchChange,
  onClearSearch,
  statusFilter,
  onStatusChange,
  workTypeFilter,
  onWorkTypeChange,
  sortBy,
  onSortChange,
  isLoading,
  jobs,
  sortedJobs,
  selectedJobId,
  onSelectJob,
  onAddFirst,
  onClearFilters,
  selectedJob,
  parsing,
  attaching,
  resumes,
  onParse,
  onCreateApplication,
  onQuickATSCheck,
  onAttachResume,
}: TrackerWorkspaceProps) {
  return (
    <>
      {/* Search & Filters Controls (extracted: TrackerFilterBar) */}
      <TrackerFilterBar
        searchQuery={searchQuery}
        onSearchChange={onSearchChange}
        onClearSearch={onClearSearch}
        statusFilter={statusFilter}
        onStatusChange={onStatusChange}
        workTypeFilter={workTypeFilter}
        onWorkTypeChange={onWorkTypeChange}
        sortBy={sortBy}
        onSortChange={onSortChange}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Job List (extracted: TrackerJobList) */}
        <TrackerJobList
          isLoading={isLoading}
          jobs={jobs}
          sortedJobs={sortedJobs}
          selectedJobId={selectedJobId}
          onSelect={onSelectJob}
          onAddFirst={onAddFirst}
          onClearFilters={onClearFilters}
        />

        {/* Job Detail / Parsed JD Panel (extracted: TrackerDetailPane) */}
        <TrackerDetailPane
          selectedJob={selectedJob}
          parsing={parsing}
          attaching={attaching}
          resumes={resumes}
          onParse={onParse}
          onCreateApplication={onCreateApplication}
          onQuickATSCheck={onQuickATSCheck}
          onAttachResume={onAttachResume}
        />
      </div>
    </>
  );
}
