import { statusColor } from "../../pages/jobs/jobs-shared";

interface TrackerJob {
  _id: string;
  jobTitle: string;
  companyName: string;
  location?: string;
  workType?: string;
  status?: string;
  parsedJD?: unknown | null;
}

interface TrackerJobListProps {
  isLoading: boolean;
  jobs: TrackerJob[];
  sortedJobs: TrackerJob[];
  selectedJobId: string | null;
  onSelect: (jobId: string) => void;
  onAddFirst: () => void;
  onClearFilters: () => void;
}

/**
 * JobsPage tracker job-list extraction. Presentational: list state in,
 * select/add-first/clear out. Selected card exposes aria-pressed.
 */
export function TrackerJobList({
  isLoading,
  jobs,
  sortedJobs,
  selectedJobId,
  onSelect,
  onAddFirst,
  onClearFilters,
}: TrackerJobListProps) {
  return (
    <div className="lg:col-span-1 space-y-3 max-h-[calc(100vh-12rem)] overflow-y-auto pr-2">
      {isLoading ? (
        <div aria-label="Loading jobs" className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="animate-pulse border rounded-lg p-4 h-28 bg-gray-100"
            />
          ))}
        </div>
      ) : jobs.length === 0 ? (
        <div className="text-center py-12 border rounded-lg">
          <p className="text-muted-foreground mb-3">No jobs yet</p>
          <button
            onClick={onAddFirst}
            className="px-4 py-2 bg-primary text-white rounded-lg text-sm cursor-pointer hover:bg-primary/90"
          >
            Add Your First Job
          </button>
        </div>
      ) : sortedJobs.length === 0 ? (
        <div className="text-center py-12 border border-dashed rounded-lg bg-gray-50/50">
          <p className="text-muted-foreground text-sm">
            No matching jobs found
          </p>
          <button
            onClick={onClearFilters}
            className="mt-2 text-xs font-semibold text-primary hover:underline cursor-pointer"
          >
            Clear Filters
          </button>
        </div>
      ) : (
        sortedJobs.map((job) => (
          <button
            key={job._id}
            onClick={() => onSelect(job._id)}
            aria-pressed={selectedJobId === job._id}
            aria-label={`Select ${job.jobTitle} at ${job.companyName}`}
            className={`w-full text-left border rounded-lg p-4 transition-all hover:shadow-md cursor-pointer ${
              selectedJobId === job._id
                ? "border-primary ring-1 ring-primary/20"
                : "hover:border-gray-300"
            }`}
          >
            <h3 className="font-semibold text-sm truncate">{job.jobTitle}</h3>
            <p className="text-sm text-muted-foreground mt-0.5">
              {job.companyName}
            </p>
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">
                {job.location}
              </span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                {job.workType}
              </span>
              <span
                className={`text-xs px-2 py-0.5 rounded-full capitalize ${statusColor(job.status ?? "")}`}
              >
                {job.status}
              </span>
            </div>
            {!job.parsedJD && (
              <span className="inline-block mt-2 text-xs text-orange-600 bg-orange-50 px-2 py-0.5 rounded">
                Not parsed
              </span>
            )}
          </button>
        ))
      )}
    </div>
  );
}
