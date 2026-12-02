import { GhostChip } from "../GhostChip";

interface FeedJob {
  _id: string;
  jobTitle: string;
  companyName: string;
  workType?: string;
  employmentType?: string;
  description?: string;
  relevanceScore?: number;
  skillsMatchedCount?: number;
  isWatchMatch?: boolean;
  sourceName?: string;
  firstSeenAt?: string;
  ghostRisk?: number;
  ghostReasons?: string[];
  userGhostVerdict?: "real" | "ghost";
}

interface FeedPagination {
  total?: number;
  page?: number;
  pages?: number;
  limit?: number;
}

interface CuratedFeedListProps {
  isFeedPending: boolean;
  feedJobs: FeedJob[];
  feedPagination?: FeedPagination | null;
  feedPage: number;
  onPageChange: (page: number) => void;
  onView: (job: FeedJob) => void;
  onImport: (job: FeedJob) => void;
  importing: boolean;
  onStillHiring: (jobId: string) => void;
}

/**
 * JobsPage curated-feed extraction. Presentational: feed state in,
 * view/import/dispute/paginate out.
 */
export function CuratedFeedList({
  isFeedPending,
  feedJobs,
  feedPagination,
  feedPage,
  onPageChange,
  onView,
  onImport,
  importing,
  onStillHiring,
}: CuratedFeedListProps) {
  return (
    <div className="space-y-3">
      <div className="bg-white border rounded-xl p-4 shadow-sm space-y-2">
        <h3 className="font-semibold text-sm">
          📰 Personalized Job Discovery Feed
        </h3>
        <p className="text-xs text-muted-foreground">
          This feed is automatically compiled from your master profile skills
          and active company/title watches. It excludes any jobs you have
          already imported to your tracker.
        </p>
      </div>

      {isFeedPending ? (
        <div className="py-12 flex flex-col items-center justify-center space-y-2 text-muted-foreground text-sm">
          <div className="animate-spin w-6 h-6 border-2 border-primary border-t-transparent rounded-full" />
          <span>Compiling feed...</span>
        </div>
      ) : feedJobs.length === 0 ? (
        <div className="text-center py-16 border border-dashed rounded-xl bg-gray-50/50 space-y-2">
          <span className="text-2xl">📭</span>
          <p className="text-sm font-medium text-gray-500">
            Your feed is empty.
          </p>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            Add skills to your master profile or configure title/company
            keywords in the "Keyword Watches" panel to populate your feed!
          </p>
        </div>
      ) : (
        <>
          <div className="text-xs text-muted-foreground px-1">
            Curated {feedPagination?.total || 0} matching jobs
          </div>
          {feedJobs.map((job) => (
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
                    {job.isWatchMatch && (
                      <span className="text-[9px] bg-red-50 text-red-700 border border-red-200/60 px-1.5 py-0.5 rounded-full font-bold">
                        🎯 Watched
                      </span>
                    )}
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

          {/* Feed Pagination */}
          {feedPagination && (feedPagination.pages ?? 0) > 1 && (
            <div className="flex justify-center gap-1.5 pt-2">
              {Array.from({ length: feedPagination.pages ?? 0 }).map((_, i) => (
                <button
                  key={i}
                  onClick={() => onPageChange(i + 1)}
                  aria-label={`Go to feed page ${i + 1}`}
                  className={`px-2.5 py-1 border rounded text-xs font-semibold cursor-pointer ${
                    feedPage === i + 1
                      ? "bg-primary text-white border-primary"
                      : "bg-white hover:bg-gray-50 text-gray-600"
                  }`}
                >
                  {i + 1}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
