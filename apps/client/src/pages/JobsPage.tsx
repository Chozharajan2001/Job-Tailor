import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../services/api";
import { Link } from "react-router-dom";
import { toast } from "react-hot-toast";
import { queryKeys } from "../lib/queryKeys";
import { IParsedJD, IJob, IResume } from "./jobs/jobs-shared";
import { filterAndSortJobs, selectJobById } from "./jobs/job-filters";
import { buildImportJobPayload } from "./jobs/import-payload";
import { resolveSavedSearchTargets } from "./jobs/saved-search-targets";
import { findMatchingAlert } from "./jobs/matching-alert";
import {
  resolveSearchSubmitTargets,
  shouldShowSaveSearch,
} from "./jobs/search-submit-targets";
import { resolveTrackerClearTargets } from "./jobs/tracker-clear-targets";
import { resolveTrackerSearchClearTargets } from "./jobs/tracker-search-clear-targets";
import { resolveJobsList } from "./jobs/jobs-list";
import { resolveResumesList } from "./jobs/resumes-list";
import { resolveSearchJobsList } from "./jobs/search-jobs-list";
import { resolveWatchesList } from "./jobs/watches-list";
import { resolveFeedList } from "./jobs/feed-list";
import { resolveSavedSearchesList } from "./jobs/saved-searches-list";
import { resolveAlertsList } from "./jobs/alerts-list";
import { resolveSaveSearchResetTargets } from "./jobs/save-search-reset-targets";
import { resolveIngestResetTargets } from "./jobs/ingest-reset-targets";
import { resolveWatchResetTargets } from "./jobs/watch-reset-targets";
import { resolveAddSourceCloseTargets } from "./jobs/add-source-close-targets";
import { resolveJobModalCloseTargets } from "./jobs/job-modal-close-targets";
import { resolveJobModalOpenTargets } from "./jobs/job-modal-open-targets";
import { resolveApplicationModalCloseTargets } from "./jobs/application-modal-close-targets";
import { resolveApplicationModalOpenTargets } from "./jobs/application-modal-open-targets";
import { resolveUploadModalCloseTargets } from "./jobs/upload-modal-close-targets";
import { resolveQuickATSModalCloseTargets } from "./jobs/quick-ats-modal-close-targets";
import { resolveSelectedSearchJobCloseTargets } from "./jobs/selected-search-job-close-targets";
import { resolveSelectedSearchJobOpenTargets } from "./jobs/selected-search-job-open-targets";
import { resolveQuickATSModalOpenTargets } from "./jobs/quick-ats-modal-open-targets";
import { resolveAttachResumeTargets } from "./jobs/attach-resume-targets";
import { resolveParseJobTargets } from "./jobs/parse-job-targets";
import { resolveSaveSearchCloseTargets } from "./jobs/save-search-close-targets";
import { resolveSaveSearchOpenTargets } from "./jobs/save-search-open-targets";
import { resolveAddSourceOpenTargets } from "./jobs/add-source-open-targets";
import { buildCreateWatchPayload, parseWatchType } from "./jobs/watch-payload";
import { getMutationErrorMessage } from "./jobs/mutation-error-message";
import {
  buildIngestSuccessMessage,
  buildIngestErrorMessage,
} from "./jobs/ingest-messages";
import { buildIngestRequest } from "./jobs/ingest-request";
import { buildWatchToggleRequest } from "./jobs/watch-toggle-request";
import { buildCreateWatchRequest } from "./jobs/create-watch-request";
import { buildWatchDeleteUrl } from "./jobs/watch-delete-url";
import { buildAlertSubscriptionRequest } from "./jobs/alert-subscription-request";
import { buildAlertReadUrl } from "./jobs/alert-read-url";
import { buildSavedSearchDeleteUrl } from "./jobs/saved-search-delete-url";
import { buildAnalyticsClickRequest } from "./jobs/analytics-click-request";
import { buildFeedbackPayload } from "./jobs/feedback-payload";
import { FEEDBACK_URL } from "./jobs/feedback-url";
import { SOURCES_URL } from "./jobs/sources-url";
import { JOBS_URL } from "./jobs/jobs-url";
import { SAVED_SEARCHES_URL } from "./jobs/saved-searches-url";
import { WATCHES_URL } from "./jobs/watches-url";
import { RESUMES_URL } from "./jobs/resumes-url";
import { RESUMES_QUERY_KEY } from "./jobs/resumes-query-key";
import { SEARCH_SOURCES_QUERY_KEY } from "./jobs/search-sources-query-key";
import { WATCHES_QUERY_KEY } from "./jobs/watches-query-key";
import { SAVED_SEARCHES_QUERY_KEY } from "./jobs/saved-searches-query-key";
import { JOB_ALERTS_QUERY_KEY } from "./jobs/job-alerts-query-key";
import { SEARCH_ANALYTICS_DASHBOARD_QUERY_KEY } from "./jobs/search-analytics-dashboard-query-key";
import { JOBS_QUERY_KEY } from "./jobs/jobs-query-key";
import { GLOBAL_SEARCH_INVALIDATION_KEY } from "./jobs/global-search-invalidation-key";
import { APPLICATIONS_INVALIDATION_KEY } from "./jobs/applications-invalidation-key";
import { FEED_INVALIDATION_KEY } from "./jobs/feed-invalidation-key";
import { ANALYTICS_DASHBOARD_URL } from "./jobs/analytics-dashboard-url";
import { ALERTS_URL } from "./jobs/alerts-url";
import { buildApplicationPayload } from "./jobs/application-payload";
import { buildGlobalSearchUrl } from "./jobs/global-search-url";
import { buildFeedUrl } from "./jobs/feed-url";
import { buildFeedQueryKey } from "./jobs/feed-query-key";
import {
  isGlobalSearchActive,
  isFeedQueryEnabled,
  isQualityQueryEnabled,
} from "./jobs/query-enabled";
import { buildTrustRequest } from "./jobs/trust-request";
import { getAlertErrorMessage } from "./jobs/alert-error-message";
import { buildAttachResumeRequest } from "./jobs/attach-resume-request";
import { buildApplicationsRequest } from "./jobs/applications-request";
import { buildCleanupRequest } from "./jobs/cleanup-request";
import { buildQuickATSRequest } from "./jobs/quick-ats-request";
import { buildParseJDUrl } from "./jobs/parse-jd-url";
import { buildGlobalSearchQueryKey } from "./jobs/global-search-query-key";
import { resolveSearchRefreshTargets } from "./jobs/search-refresh-targets";
import { TrackerWorkspace } from "../components/jobs/TrackerWorkspace";
import { GlobalSearchWorkspace } from "../components/jobs/GlobalSearchWorkspace";
import { JobsModals } from "../components/jobs/JobsModals";
import { SearchJobDetailModal } from "../components/jobs/SearchJobDetailModal";
import { WorkspaceTabs } from "../components/jobs/WorkspaceTabs";

export default function JobsPage() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [showApplicationModal, setShowApplicationModal] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showQuickATSModal, setShowQuickATSModal] = useState(false);
  const [showAddSourceModal, setShowAddSourceModal] = useState(false);

  // ─── Search & Filter States ──────────────────────────────────
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [workTypeFilter, setWorkTypeFilter] = useState("all");
  const [sortBy, setSortBy] = useState("newest");

  // ─── Tab State ────────────────────────────────────────────────
  const [activeSearchTab, setActiveSearchTab] = useState<"tracker" | "global">(
    "tracker",
  );

  // ─── Global Search States ────────────────────────────────────
  const [globalSearchInput, setGlobalSearchInput] = useState("");
  const [globalLocationInput, setGlobalLocationInput] = useState("");
  const [globalWorkType, setGlobalWorkType] = useState("all");
  const [globalEmploymentType, setGlobalEmploymentType] = useState("all");
  const [globalSalaryMin, setGlobalSalaryMin] = useState("");
  const [globalSortBy, setGlobalSortBy] = useState("relevance");
  const [globalHideGhosts, setGlobalHideGhosts] = useState(false);
  const [globalPage, setGlobalPage] = useState(1);
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [submittedLocation, setSubmittedLocation] = useState("");

  const [selectedSearchJob, setSelectedSearchJob] = useState<any | null>(null);
  const handleViewSearchJob = (job: any) => {
    const req = buildAnalyticsClickRequest(job);
    if (!req) return;
    const t = resolveSelectedSearchJobOpenTargets(job);
    setSelectedSearchJob(t.selectedSearchJob);
    api.post(req.url, req.body).catch((err) => {
      console.error("Failed to log search query click:", err);
    });
  };
  const [saveSearchName, setSaveSearchName] = useState("");
  const [showSaveSearchModal, setShowSaveSearchModal] = useState(false);

  // Ingestion States
  const [ingestUrlInput, setIngestUrlInput] = useState("");

  const quickATSMutation = useMutation({
    mutationFn: async (jobId: string) => {
      const req = buildQuickATSRequest(jobId);
      const response = await api.post<{
        atsScore: {
          overallScore: number;
          keywordMatchScore: number;
          breakdown: {
            matchedSkills: Array<{ skill: string; presentInResume: boolean }>;
            missingSkills: Array<{
              skill: string;
              required: boolean;
              suggestion: string;
            }>;
          };
        };
        resumeSource: string;
        resumeVersionLabel: string;
        message: string;
      }>(req.url, req.body);
      return response.data;
    },
    onError: (error: any) => {
      toast.error(
        getMutationErrorMessage(
          error,
          "Quick ATS check failed. Please ensure you have a resume set up.",
        ),
      );
    },
  });

  const stillHiringMutation = useMutation({
    mutationFn: (canonicalJobId: string) =>
      api.post(
        FEEDBACK_URL,
        buildFeedbackPayload(canonicalJobId, "still_hiring"),
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...GLOBAL_SEARCH_INVALIDATION_KEY],
      });
      queryClient.invalidateQueries({ queryKey: [...FEED_INVALIDATION_KEY] });
      toast.success("Marked as still hiring");
    },
  });

  const attachResumeMutation = useMutation({
    mutationFn: async (params: { jobId: string; resumeId: string }) => {
      const req = buildAttachResumeRequest(params);
      const response = await api.patch<{ job: IJob }>(req.url, req.body);
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...JOBS_QUERY_KEY] });
      queryClient.invalidateQueries({
        queryKey: [...GLOBAL_SEARCH_INVALIDATION_KEY],
      });
      toast.success("Resume attached to job!");
    },
    onError: (error: any) => {
      toast.error(getMutationErrorMessage(error, "Failed to attach resume."));
    },
  });

  // ─── Fetch Jobs ─────────────────────────────────────────────
  const { data: jobsRes, isLoading } = useQuery({
    queryKey: queryKeys.jobs.list({ page: 1, limit: 50 }),
    queryFn: () =>
      api.get<{ jobs: IJob[]; pagination: unknown }>(JOBS_URL, {
        limit: 50,
        page: 1,
      }),
  });
  const jobs = resolveJobsList(jobsRes);

  // ─── Fetch Resumes for dropdown ─────────────────────────────
  const { data: resumesRes } = useQuery({
    queryKey: [...RESUMES_QUERY_KEY],
    queryFn: () => api.get<{ resumes: IResume[] }>(RESUMES_URL),
  });
  const resumes = resolveResumesList(resumesRes);

  // ─── Global Search Queries ──────────────────────────────────
  const {
    data: searchRes,
    isLoading: isSearchPending,
    refetch: refetchSearch,
  } = useQuery({
    queryKey: buildGlobalSearchQueryKey({
      submittedQuery,
      submittedLocation,
      globalWorkType,
      globalEmploymentType,
      globalSalaryMin,
      globalSortBy,
      globalHideGhosts,
      globalPage,
    }),
    queryFn: () =>
      api.get<{
        jobs: any[];
        pagination: {
          total: number;
          page: number;
          pages: number;
          limit: number;
        };
      }>(
        buildGlobalSearchUrl({
          submittedQuery,
          submittedLocation,
          globalWorkType,
          globalEmploymentType,
          globalSalaryMin,
          globalSortBy,
          globalHideGhosts,
          globalPage,
        }),
      ),
    enabled: isGlobalSearchActive(activeSearchTab),
  });
  const isSearching = isSearchPending;
  const searchPagination = searchRes?.data?.pagination;
  const searchJobsList = resolveSearchJobsList(searchRes);

  // ─── Curated Feed & Watches states ────────────────────────────
  const [globalSubTab, setGlobalSubTab] = useState<
    "search" | "feed" | "quality"
  >("search");
  const [newWatchValue, setNewWatchValue] = useState("");
  const [newWatchType, setNewWatchType] = useState<"company" | "title">(
    "company",
  );

  // Watches query
  const { data: watchesRes, refetch: refetchWatches } = useQuery({
    queryKey: [...WATCHES_QUERY_KEY],
    queryFn: () => api.get<{ watches: any[] }>(WATCHES_URL),
    enabled: isGlobalSearchActive(activeSearchTab),
  });
  const watches = resolveWatchesList(watchesRes);

  // Feed query
  const [feedPage, setFeedPage] = useState(1);
  const {
    data: feedRes,
    refetch: refetchFeed,
    isPending: isFeedPending,
  } = useQuery({
    queryKey: buildFeedQueryKey(feedPage),
    queryFn: () =>
      api.get<{ feed: any[]; pagination: any }>(buildFeedUrl(feedPage)),
    enabled: isFeedQueryEnabled(activeSearchTab, globalSubTab),
  });
  const feedJobs = resolveFeedList(feedRes);
  const feedPagination = feedRes?.data?.pagination;

  const { data: savedSearchesRes, refetch: refetchSavedSearches } = useQuery({
    queryKey: [...SAVED_SEARCHES_QUERY_KEY],
    queryFn: () => api.get<{ savedSearches: any[] }>(SAVED_SEARCHES_URL),
    enabled: isGlobalSearchActive(activeSearchTab),
  });
  const savedSearches = resolveSavedSearchesList(savedSearchesRes);

  const { data: alertsRes, refetch: refetchAlerts } = useQuery({
    queryKey: [...JOB_ALERTS_QUERY_KEY],
    queryFn: () => api.get<{ alerts: any[] }>(ALERTS_URL),
    enabled: isGlobalSearchActive(activeSearchTab),
    refetchInterval: 15000, // Poll alerts every 15s
  });
  const alerts = resolveAlertsList(alertsRes);

  // Quality Dashboard Query
  const { data: analyticsRes, refetch: refetchAnalytics } = useQuery({
    queryKey: [...SEARCH_ANALYTICS_DASHBOARD_QUERY_KEY],
    queryFn: () => api.get<any>(ANALYTICS_DASHBOARD_URL),
    enabled: isQualityQueryEnabled(activeSearchTab, globalSubTab),
  });
  const analyticsData = analyticsRes?.data?.data;

  const markAlertReadMutation = useMutation({
    mutationFn: (alertId: string) => api.patch(buildAlertReadUrl(alertId)),
    onSuccess: () => {
      refetchAlerts();
    },
  });

  const dismissAllAlertsMutation = useMutation({
    mutationFn: () => api.patch("/search/alerts/read-all"),
    onSuccess: () => {
      refetchAlerts();
    },
  });

  const deleteSavedSearchMutation = useMutation({
    mutationFn: (id: string) => api.delete(buildSavedSearchDeleteUrl(id)),
    onSuccess: () => {
      refetchSavedSearches();
    },
  });

  const toggleAlertSubscriptionMutation = useMutation({
    mutationFn: (params: { id: string; inAppEnabled: boolean }) => {
      const req = buildAlertSubscriptionRequest(params);
      return api.patch(req.url, req.body);
    },
    onSuccess: () => {
      refetchSavedSearches();
    },
  });

  // Watch Mutations
  const createWatchMutation = useMutation({
    mutationFn: (params: { type: "company" | "title"; value: string }) => {
      const req = buildCreateWatchRequest(params.type, params.value);
      return api.post(req.url, req.body);
    },
    onSuccess: () => {
      refetchWatches();
      if (globalSubTab === "feed") refetchFeed();
      const t = resolveWatchResetTargets();
      setNewWatchValue(t.newWatchValue);
    },
    onError: (err: any) => {
      alert(getAlertErrorMessage(err, "Failed to add watch keyword."));
    },
  });

  const toggleWatchMutation = useMutation({
    mutationFn: (params: { id: string; isEnabled: boolean }) => {
      const req = buildWatchToggleRequest(params);
      return api.patch(req.url, req.body);
    },
    onSuccess: () => {
      refetchWatches();
      if (globalSubTab === "feed") refetchFeed();
    },
  });

  const deleteWatchMutation = useMutation({
    mutationFn: (id: string) => api.delete(buildWatchDeleteUrl(id)),
    onSuccess: () => {
      refetchWatches();
      if (globalSubTab === "feed") refetchFeed();
    },
  });

  const submitFeedbackMutation = useMutation({
    mutationFn: (params: {
      canonicalJobId: string;
      interactionType: "flag_expired" | "flag_spam";
      feedbackComment?: string;
    }) => api.post(FEEDBACK_URL, params),
    onSuccess: () => {
      alert("Feedback submitted. Thank you for keeping search quality high!");
      const c = resolveSelectedSearchJobCloseTargets();
      setSelectedSearchJob(c.selectedSearchJob);
      refetchSearch();
      const t = resolveSearchRefreshTargets(globalSubTab);
      if (t.refetchFeed) refetchFeed();
      if (t.refetchAnalytics) refetchAnalytics();
    },
    onError: (err: any) => {
      alert(getAlertErrorMessage(err, "Failed to submit feedback."));
    },
  });

  const runCleanupMutation = useMutation({
    mutationFn: () => {
      const req = buildCleanupRequest();
      return api.post(req.url, req.body);
    },
    onSuccess: () => {
      alert("Verification scanner completed successfully!");
      refetchSearch();
      const t = resolveSearchRefreshTargets(globalSubTab);
      if (t.refetchFeed) refetchFeed();
      if (t.refetchAnalytics) refetchAnalytics();
    },
    onError: (err: any) => {
      alert(getAlertErrorMessage(err, "Failed to run verification scanner."));
    },
  });

  const updateTrustMutation = useMutation({
    mutationFn: (params: { id: string; trustScore: number }) => {
      const req = buildTrustRequest(params);
      return api.post(req.url, req.body);
    },
    onSuccess: () => {
      alert("Source trust score updated!");
      refetchAnalytics();
    },
    onError: (err: any) => {
      alert(getAlertErrorMessage(err, "Failed to update trust score."));
    },
  });

  const createSourceMutation = useMutation({
    mutationFn: async (data: {
      name: string;
      sourceType: "manual_paste" | "public_job_page";
      baseUrl: string;
      crawlFrequency: number;
      extractionStrategy: "html_metadata" | "json_ld" | "manual_input";
      trustScore?: number;
    }) => {
      const response = await api.post(SOURCES_URL, data);
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...SEARCH_SOURCES_QUERY_KEY],
      });
      refetchAnalytics();
      const t = resolveAddSourceCloseTargets();
      setShowAddSourceModal(t.showAddSourceModal);
    },
    onError: (err: any) => {
      alert(getAlertErrorMessage(err, "Failed to register source"));
    },
  });

  const { data: sourcesRes } = useQuery({
    queryKey: [...SEARCH_SOURCES_QUERY_KEY],
    queryFn: () => api.get<{ sources: any[] }>(SOURCES_URL),
    enabled: isGlobalSearchActive(activeSearchTab),
  });
  const searchSources = sourcesRes?.data?.sources || [];

  // ─── Ingest mutations ───────────────────────────────────────
  const ingestUrlMutation = useMutation({
    mutationFn: (url: string) => {
      const req = buildIngestRequest(url);
      return api.post(req.url, req.body);
    },
    onSuccess: (res: any) => {
      const t = resolveIngestResetTargets();
      setIngestUrlInput(t.ingestUrlInput);
      queryClient.invalidateQueries({
        queryKey: [...GLOBAL_SEARCH_INVALIDATION_KEY],
      });
      alert(buildIngestSuccessMessage(res.data.job));
    },
    onError: (err: any) => {
      alert(buildIngestErrorMessage(err));
    },
  });

  const saveSearchMutation = useMutation({
    mutationFn: (data: { name: string; query?: string; filters: any }) =>
      api.post(SAVED_SEARCHES_URL, data),
    onSuccess: () => {
      refetchSavedSearches();
      const t = resolveSaveSearchResetTargets();
      setShowSaveSearchModal(t.showSaveSearchModal);
      setSaveSearchName(t.saveSearchName);
      alert("Search alert saved successfully!");
    },
  });

  const importToTrackerMutation = useMutation({
    mutationFn: (job: any) =>
      api.post<{ job: IJob }>(JOBS_URL, buildImportJobPayload(job)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...JOBS_QUERY_KEY] });
      alert("Job successfully imported to your tracker!");
    },
  });

  // ─── Create Job Mutation ─────────────────────────────────────
  const createJobMutation = useMutation({
    mutationFn: (data: {
      companyName: string;
      jobTitle: string;
      location: string;
      workType: string;
      employmentType: string;
      jdRawText: string;
      jobLink?: string;
      attachedResumeId?: string;
    }) => api.post<{ job: IJob }>(JOBS_URL, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...JOBS_QUERY_KEY] });
      queryClient.invalidateQueries({ queryKey: [...RESUMES_QUERY_KEY] });
      toast.success("Job added successfully!");
      const t = resolveJobModalCloseTargets();
      setShowModal(t.showModal);
    },
    onError: (error: any) => {
      toast.error(
        getMutationErrorMessage(
          error,
          "Failed to create job. Please try again.",
        ),
      );
    },
  });

  // ─── Parse JD Mutation ───────────────────────────────────────
  const parseJDMutation = useMutation({
    mutationFn: (jobId: string) => api.post<IParsedJD>(buildParseJDUrl(jobId)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...JOBS_QUERY_KEY] });
      toast.success("JD parsed successfully!");
    },
    onError: (error: any) => {
      toast.error(
        getMutationErrorMessage(
          error,
          "Failed to parse JD. The AI provider may be unavailable — please try again.",
        ),
        { duration: 8000 },
      );
    },
  });

  // ─── Create Application Mutation ────────────────────────────
  const createAppMutation = useMutation({
    mutationFn: (data: {
      jobId: string;
      resumeId?: string;
      status?: string;
    }) => {
      const req = buildApplicationsRequest(data);
      return api.post(req.url, req.body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...APPLICATIONS_INVALIDATION_KEY],
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.analytics.overview(),
      });
      toast.success("Application created!");
      const t = resolveApplicationModalCloseTargets();
      setShowApplicationModal(t.showApplicationModal);
    },
    onError: (error: any) => {
      toast.error(
        getMutationErrorMessage(error, "Failed to create application."),
      );
    },
  });

  // ─── Filter & Sort Logic (extracted: filterAndSortJobs) ───
  const sortedJobs = filterAndSortJobs(jobs, {
    searchQuery,
    statusFilter,
    workTypeFilter,
    sortBy,
  });

  const selectedJob = selectJobById(jobs, selectedJobId);

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      {/* Sliding Tab Selector (extracted: WorkspaceTabs) */}
      <WorkspaceTabs
        activeTab={activeSearchTab}
        trackerCount={jobs.length}
        onChange={setActiveSearchTab}
      />

      {activeSearchTab === "global" ? (
        <GlobalSearchWorkspace
          alerts={alerts}
          dismissingAll={dismissAllAlertsMutation.isPending}
          onDismissAll={() => dismissAllAlertsMutation.mutate()}
          onViewAlert={handleViewSearchJob}
          onDismissAlert={(id) => markAlertReadMutation.mutate(id)}
          onImportAlert={(job, alertId) => {
            importToTrackerMutation.mutate(job);
            markAlertReadMutation.mutate(alertId);
          }}
          ingestUrlInput={ingestUrlInput}
          onIngestUrlChange={setIngestUrlInput}
          ingesting={ingestUrlMutation.isPending}
          onIngestSubmit={() => ingestUrlMutation.mutate(ingestUrlInput)}
          savedSearches={savedSearches}
          onRunSavedSearch={(s) => {
            const t = resolveSavedSearchTargets(s);
            setGlobalSearchInput(t.globalSearchInput);
            setGlobalLocationInput(t.globalLocationInput);
            setGlobalWorkType(t.globalWorkType);
            setSubmittedQuery(t.submittedQuery);
            setSubmittedLocation(t.submittedLocation);
            setGlobalPage(t.globalPage);
          }}
          onToggleSavedSearchAlerts={(id, inAppEnabled) =>
            toggleAlertSubscriptionMutation.mutate({ id, inAppEnabled })
          }
          onDeleteSavedSearch={(id) => deleteSavedSearchMutation.mutate(id)}
          watches={watches}
          newWatchValue={newWatchValue}
          onNewWatchValueChange={setNewWatchValue}
          newWatchType={newWatchType}
          onNewWatchTypeChange={(v) => setNewWatchType(parseWatchType(v))}
          creatingWatch={createWatchMutation.isPending}
          onCreateWatch={() =>
            createWatchMutation.mutate(
              buildCreateWatchPayload(newWatchType, newWatchValue),
            )
          }
          onToggleWatch={(id, isEnabled) =>
            toggleWatchMutation.mutate({ id, isEnabled })
          }
          onDeleteWatch={(id) => deleteWatchMutation.mutate(id)}
          globalSubTab={globalSubTab}
          onSubTabChange={setGlobalSubTab}
          globalSearchInput={globalSearchInput}
          onSearchInputChange={setGlobalSearchInput}
          globalLocationInput={globalLocationInput}
          onLocationChange={setGlobalLocationInput}
          globalWorkType={globalWorkType}
          onWorkTypeChange={(v) => {
            setGlobalWorkType(v);
            setGlobalPage(1);
          }}
          globalEmploymentType={globalEmploymentType}
          onEmploymentTypeChange={(v) => {
            setGlobalEmploymentType(v);
            setGlobalPage(1);
          }}
          globalSalaryMin={globalSalaryMin}
          onSalaryMinChange={(v) => {
            setGlobalSalaryMin(v);
            setGlobalPage(1);
          }}
          globalSortBy={globalSortBy}
          onSortByChange={(v) => {
            setGlobalSortBy(v);
            setGlobalPage(1);
          }}
          globalHideGhosts={globalHideGhosts}
          onHideGhostsChange={(v) => {
            setGlobalHideGhosts(v);
            setGlobalPage(1);
          }}
          showSaveSearch={shouldShowSaveSearch(
            submittedQuery,
            submittedLocation,
          )}
          onSaveSearch={() => {
            const t = resolveSaveSearchOpenTargets();
            setShowSaveSearchModal(t.showSaveSearchModal);
          }}
          onSearch={() => {
            const t = resolveSearchSubmitTargets(
              globalSearchInput,
              globalLocationInput,
            );
            setSubmittedQuery(t.submittedQuery);
            setSubmittedLocation(t.submittedLocation);
            setGlobalPage(t.globalPage);
          }}
          isSearching={isSearching}
          submittedQuery={submittedQuery}
          submittedLocation={submittedLocation}
          searchJobsList={searchJobsList}
          searchPagination={searchPagination}
          globalPage={globalPage}
          onGlobalPageChange={setGlobalPage}
          onViewSearchJob={handleViewSearchJob}
          onImportSearchJob={(job) => importToTrackerMutation.mutate(job)}
          importing={importToTrackerMutation.isPending}
          onStillHiringSearch={(id) => stillHiringMutation.mutate(id)}
          isFeedPending={isFeedPending}
          feedJobs={feedJobs}
          feedPagination={feedPagination}
          feedPage={feedPage}
          onFeedPageChange={setFeedPage}
          onViewFeedJob={handleViewSearchJob}
          onImportFeedJob={(job) => {
            importToTrackerMutation.mutate(job);
            const matchingAlert = findMatchingAlert(alerts, job._id);
            if (matchingAlert) {
              markAlertReadMutation.mutate(matchingAlert._id);
            }
          }}
          onStillHiringFeed={(id) => stillHiringMutation.mutate(id)}
          analyticsData={analyticsData}
          verifying={runCleanupMutation.isPending}
          onVerifyLinks={() => runCleanupMutation.mutate()}
          onRegisterSource={() => {
            const t = resolveAddSourceOpenTargets();
            setShowAddSourceModal(t.showAddSourceModal);
          }}
          onTrustOverride={({ id, trustScore }) =>
            updateTrustMutation.mutate({ id, trustScore })
          }
        />
      ) : (
        <>
          {/* Tracker workspace (extracted: TrackerWorkspace = filter bar + job list + detail pane) */}
          <TrackerWorkspace
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onClearSearch={() => {
              const t = resolveTrackerSearchClearTargets();
              setSearchQuery(t.searchQuery);
            }}
            statusFilter={statusFilter}
            onStatusChange={setStatusFilter}
            workTypeFilter={workTypeFilter}
            onWorkTypeChange={setWorkTypeFilter}
            sortBy={sortBy}
            onSortChange={setSortBy}
            isLoading={isLoading}
            jobs={jobs}
            sortedJobs={sortedJobs}
            selectedJobId={selectedJobId}
            onSelectJob={setSelectedJobId}
            onAddFirst={() => {
              const t = resolveJobModalOpenTargets();
              setShowModal(t.showModal);
            }}
            onClearFilters={() => {
              const t = resolveTrackerClearTargets();
              setSearchQuery(t.searchQuery);
              setStatusFilter(t.statusFilter);
              setWorkTypeFilter(t.workTypeFilter);
            }}
            selectedJob={selectedJob}
            parsing={parseJDMutation.isPending}
            attaching={attachResumeMutation.isPending}
            resumes={resumes}
            onParse={() => {
              const t = resolveParseJobTargets(selectedJob);
              if (t) parseJDMutation.mutate(t.jobId);
            }}
            onCreateApplication={() => {
              const t = resolveApplicationModalOpenTargets(selectedJob);
              if (!t) return;
              setSelectedJobId(t.selectedJobId);
              setShowApplicationModal(t.showApplicationModal);
            }}
            onQuickATSCheck={() => {
              const t = resolveQuickATSModalOpenTargets(selectedJob);
              if (!t) return;
              setShowQuickATSModal(t.showQuickATSModal);
              quickATSMutation.mutate(t.jobId);
            }}
            onAttachResume={(resumeId) => {
              const t = resolveAttachResumeTargets(selectedJob, resumeId);
              if (t) attachResumeMutation.mutate(t);
            }}
          />
        </>
      )}

      {/* Canonical Job Details modal (extracted: SearchJobDetailModal) */}
      {selectedSearchJob && (
        <SearchJobDetailModal
          job={selectedSearchJob}
          reporting={submitFeedbackMutation.isPending}
          importing={importToTrackerMutation.isPending}
          onClose={() => {
            const t = resolveSelectedSearchJobCloseTargets();
            setSelectedSearchJob(t.selectedSearchJob);
          }}
          onStillHiring={(id) => stillHiringMutation.mutate(id)}
          onReportDead={(id) =>
            submitFeedbackMutation.mutate(buildFeedbackPayload(id, "dead"))
          }
          onReportSpam={(id) =>
            submitFeedbackMutation.mutate(buildFeedbackPayload(id, "spam"))
          }
          onImport={(job) => {
            importToTrackerMutation.mutate(job);
            const t = resolveSelectedSearchJobCloseTargets();
            setSelectedSearchJob(t.selectedSearchJob);
          }}
        />
      )}

      {/* All six dialogs (extracted: JobsModals) */}
      <JobsModals
        showSaveSearchModal={showSaveSearchModal}
        saveSearchName={saveSearchName}
        onSaveSearchNameChange={setSaveSearchName}
        submittedQuery={submittedQuery}
        submittedLocation={submittedLocation}
        globalWorkType={globalWorkType}
        saveSearchMutation={saveSearchMutation}
        onCloseSaveSearch={() => {
          const t = resolveSaveSearchCloseTargets();
          setShowSaveSearchModal(t.showSaveSearchModal);
        }}
        showJDPasteModal={showModal}
        onSubmitJob={(data) => createJobMutation.mutate(data)}
        creatingJob={createJobMutation.isPending}
        onCloseJDPaste={() => {
          const t = resolveJobModalCloseTargets();
          setShowModal(t.showModal);
        }}
        showApplicationModal={showApplicationModal}
        selectedJob={selectedJob}
        resumes={resumes}
        onSubmitApplication={(data) => {
          const payload = buildApplicationPayload(
            data,
            selectedJob?._id ?? null,
          );
          if (payload) createAppMutation.mutate(payload);
        }}
        creatingApplication={createAppMutation.isPending}
        onCloseApplication={() => {
          const t = resolveApplicationModalCloseTargets();
          setShowApplicationModal(t.showApplicationModal);
        }}
        showUploadModal={showUploadModal}
        onCloseUpload={() => {
          const t = resolveUploadModalCloseTargets();
          setShowUploadModal(t.showUploadModal);
        }}
        onUploadSuccess={(pdfUrl) => {
          console.log("Resume uploaded:", pdfUrl);
        }}
        showAddSourceModal={showAddSourceModal}
        onCloseAddSource={() => {
          const t = resolveAddSourceCloseTargets();
          setShowAddSourceModal(t.showAddSourceModal);
        }}
        onSubmitSource={(data) => createSourceMutation.mutate(data)}
        creatingSource={createSourceMutation.isPending}
        showQuickATSModal={showQuickATSModal}
        quickATSMutation={quickATSMutation}
        onCloseQuickATS={() => {
          const t = resolveQuickATSModalCloseTargets();
          setShowQuickATSModal(t.showQuickATSModal);
        }}
      />
    </div>
  );
}

// ══════════════════════════════════════════════════════════════
// Sub-components
// ══════════════════════════════════════════════════════════════
