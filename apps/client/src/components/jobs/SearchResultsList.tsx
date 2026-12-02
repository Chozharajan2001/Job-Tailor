import { GhostChip } from "../GhostChip";

interface SearchJob {
  _id: string;
  jobTitle: string;
  companyName: string;
  workType?: string;
  employmentType?: string;
  description?: string;
  relevanceScore?: number;
  skillsMatchedCount?: number;
  sourceName?: string;
  firstSeenAt?: string;
  ghostRisk?: number;
  ghostReasons?: string[];
  userGhostVerdict?: "real" | "ghost";
}

interface SearchPagination {
  total?: number;
  page?: number;
  pages?: number;
  limit?: number;
}

interface SearchResultsListProps {
  isSearching: boolean;
  submittedQuery: string;
  submittedLocation: string;
  searchJobsList: SearchJob[];
  searchPagination?: SearchPagination | null;
  globalPage: number;
  onPageChange: (page: number) => void;
  onView: (job: SearchJob) => void;
  onImport: (job: SearchJob) => void;
  importing: boolean;
  onStillHiring: (jobId: string) => void;
}

/**
 * JobsPage search-index results extraction. Presentational: result state
 * in, view/import/dispute/paginate out.
 */
export function SearchResultsList({
  isSearching,
  submittedQuery,
  submittedLocation,
  searchJobsList,
  searchPagination,
  globalPage,
  onPageChange,
  onView,
  onImport,
  importing,
  onStillHiring,
}: SearchResultsListProps) {
  return (
    <div className="space-y-3">
      {isSearching ? (
        <div className="py-12 flex flex-col items-center justify-center space-y-2 text-muted-foreground text-sm">
          <div className="animate-spin w-6 h-6 border-2 border-primary border-t-transparent rounded-full" />
          <span>Searching canonical listings...</span>
        </div>
      ) : !submittedQuery && !submittedLocation ? (
        <div className="text-center py-16 border rounded-xl bg-gray-50/50 space-y-2">
          <span className="text-2xl">🔎</span>
          <p className="text-sm font-medium text-gray-500">
            Run a search above or paste a job link in the left panel to crawl
            and query jobs.
          </p>
        </div>
      ) : searchJobsList.length === 0 ? (
        <div className="text-center py-16 border border-dashed rounded-xl bg-gray-50/50">
          <p className="text-sm text-muted-foreground">
            No matching postings in our canonical database.
          </p>
        </div>
      ) : (
        <>
          <div className="text-xs text-muted-foreground px-1">
            Found {searchPagination?.total || 0} matching jobs
          </div>
          {searchJobsList.map((job) => (
            <div
              key={job._id}
              className="bg-white border rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow relative space-y-3"
            >
              <div className="flex justify-between items-start">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="font-bold text-sm text-gray-900">
                      {job.jobTitle}
                    </h4>
                    {job.relevanceScore !== undefined &&
                      job.relevanceScore > 0 && (
                        <span className="text-[9px] bg-emerald-50 text-emerald-700 border border-emerald-200/60 px-1.5 py-0.5 rounded-full font-bold">
                          {Math.min(
                            100,
                            Math.round((job.relevanceScore / 130) * 100),
                          )}
                          % Match
                        </span>
                      )}
                    {(job.skillsMatchedCount ?? 0) > 0 && (
                      <span className="text-[9px] bg-indigo-50 text-indigo-700 border border-indigo-200/60 px-1.5 py-0.5 rounded-full font-bold">
                        {job.skillsMatchedCount} skills matched
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-semibold text-primary mt-0.5">
                    {job.companyName}
                  </p>
                </div>
                <span className="text-[10px] bg-gray-100 text-gray-600 px-2 py-0.5 rounded font-medium capitalize shrink-0">
                  {job.workType} • {job.employmentType || "full-time"}
                </span>
              </div>
              <p className="text-xs text-gray-500 line-clamp-2 leading-relaxed">
                {job.description}
              </p>
              <GhostChip
                risk={job.ghostRisk}
                reasons={job.ghostReasons ?? []}
                verdict={job.userGhostVerdict}
                onStillHiring={() => onStillHiring(String(job._id))}
              />
              <div className="flex justify-between items-center text-[10px] text-muted-foreground pt-1.5 border-t">
                <div>
                  <span>
                    Source:{" "}
                    <strong className="text-gray-600">{job.sourceName}</strong>
                  </span>
                  <span className="mx-2">•</span>
                  <span>
                    Seen{" "}
                    {job.firstSeenAt
                      ? new Date(job.firstSeenAt).toLocaleDateString()
                      : "—"}
                  </span>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => onView(job)}
                    aria-label={`View ${job.jobTitle}`}
                    className="px-2.5 py-1 border rounded text-gray-600 hover:bg-gray-50 cursor-pointer"
                  >
                    View Details
                  </button>
                  <button
                    disabled={importing}
                    onClick={() => onImport(job)}
                    aria-label={`Import ${job.jobTitle} to tracker`}
                    className="px-2.5 py-1 bg-green-600 hover:bg-green-700 text-white rounded font-semibold cursor-pointer"
                  >
                    Import to Tracker
                  </button>
                </div>
              </div>
            </div>
          ))}

          {/* Pagination */}
          {searchPagination && (searchPagination.pages ?? 0) > 1 && (
            <div className="flex justify-center gap-1.5 pt-2">
              {Array.from({ length: searchPagination.pages ?? 0 }).map(
                (_, i) => (
                  <button
                    key={i}
                    onClick={() => onPageChange(i + 1)}
                    aria-label={`Go to page ${i + 1}`}
                    className={`px-2.5 py-1 border rounded text-xs font-semibold cursor-pointer ${
                      globalPage === i + 1
                        ? "bg-primary text-white border-primary"
                        : "bg-white hover:bg-gray-50 text-gray-600"
                    }`}
                  >
                    {i + 1}
                  </button>
                ),
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
