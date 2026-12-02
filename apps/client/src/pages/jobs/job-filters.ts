import type { IJob } from "./jobs-shared";

export interface JobFilterOptions {
  searchQuery: string;
  statusFilter: string;
  workTypeFilter: string;
  sortBy: string;
}

/**
 * JobsPage filter & sort extraction. Pure helper: jobs + filter state in,
 * display-ordered jobs out. Verbatim logic from the page (search matches
 * company/title/location, status + workType gates, newest/oldest/company/
 * title sorts). No data fetching, no mutations.
 */
export function filterAndSortJobs(
  jobs: IJob[],
  { searchQuery, statusFilter, workTypeFilter, sortBy }: JobFilterOptions,
): IJob[] {
  const filteredJobs = jobs.filter((job) => {
    const matchesSearch =
      job.companyName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      job.jobTitle.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (job.location &&
        job.location.toLowerCase().includes(searchQuery.toLowerCase()));

    const matchesStatus = statusFilter === "all" || job.status === statusFilter;
    const matchesWorkType =
      workTypeFilter === "all" || job.workType === workTypeFilter;

    return matchesSearch && matchesStatus && matchesWorkType;
  });

  return [...filteredJobs].sort((a, b) => {
    if (sortBy === "newest") {
      return (
        new Date(b.savedAt || 0).getTime() - new Date(a.savedAt || 0).getTime()
      );
    }
    if (sortBy === "oldest") {
      return (
        new Date(a.savedAt || 0).getTime() - new Date(b.savedAt || 0).getTime()
      );
    }
    if (sortBy === "company") {
      return a.companyName.localeCompare(b.companyName);
    }
    if (sortBy === "title") {
      return a.jobTitle.localeCompare(b.jobTitle);
    }
    return 0;
  });
}

/**
 * JobsPage selection extraction. Pure helper: jobs + id in, job or null
 * out. Verbatim logic from the page (find by _id, null when unselected
 * or missing). No state, no effects.
 */
export function selectJobById(
  jobs: IJob[],
  selectedJobId: string | null,
): IJob | null {
  if (!selectedJobId) return null;
  return jobs.find((j) => j._id === selectedJobId) ?? null;
}
