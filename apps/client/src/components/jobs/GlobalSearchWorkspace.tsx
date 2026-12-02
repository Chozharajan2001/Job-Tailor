import { MatchAlertsPanel } from "./MatchAlertsPanel";
import { CrawlerForm } from "./CrawlerForm";
import { SavedSearchesPanel } from "./SavedSearchesPanel";
import { WatchesPanel } from "./WatchesPanel";
import { DiscoverSubTabs } from "./DiscoverSubTabs";
import { GlobalSearchFilters } from "./GlobalSearchFilters";
import { SearchResultsList } from "./SearchResultsList";
import { CuratedFeedList } from "./CuratedFeedList";
import { QualityDashboard } from "./QualityDashboard";
import type { ComponentProps } from "react";

type AlertsProps = ComponentProps<typeof MatchAlertsPanel>;
type CrawlerProps = ComponentProps<typeof CrawlerForm>;
type SavedProps = ComponentProps<typeof SavedSearchesPanel>;
type WatchesProps = ComponentProps<typeof WatchesPanel>;
type SubTabsProps = ComponentProps<typeof DiscoverSubTabs>;
type FiltersProps = ComponentProps<typeof GlobalSearchFilters>;
type ResultsProps = ComponentProps<typeof SearchResultsList>;
type FeedProps = ComponentProps<typeof CuratedFeedList>;
type QualityProps = ComponentProps<typeof QualityDashboard>;

interface GlobalSearchWorkspaceProps {
  alerts: AlertsProps["alerts"];
  dismissingAll: AlertsProps["dismissingAll"];
  onDismissAll: AlertsProps["onDismissAll"];
  onViewAlert: AlertsProps["onView"];
  onDismissAlert: AlertsProps["onDismiss"];
  onImportAlert: AlertsProps["onImport"];
  ingestUrlInput: CrawlerProps["ingestUrlInput"];
  onIngestUrlChange: CrawlerProps["onIngestUrlChange"];
  ingesting: CrawlerProps["pending"];
  onIngestSubmit: CrawlerProps["onSubmit"];
  savedSearches: SavedProps["savedSearches"];
  onRunSavedSearch: SavedProps["onRunSearch"];
  onToggleSavedSearchAlerts: SavedProps["onToggleAlerts"];
  onDeleteSavedSearch: SavedProps["onDelete"];
  watches: WatchesProps["watches"];
  newWatchValue: WatchesProps["newWatchValue"];
  onNewWatchValueChange: WatchesProps["onNewWatchValueChange"];
  newWatchType: WatchesProps["newWatchType"];
  onNewWatchTypeChange: WatchesProps["onNewWatchTypeChange"];
  creatingWatch: WatchesProps["creating"];
  onCreateWatch: WatchesProps["onCreate"];
  onToggleWatch: WatchesProps["onToggle"];
  onDeleteWatch: WatchesProps["onDelete"];
  globalSubTab: SubTabsProps["globalSubTab"];
  onSubTabChange: SubTabsProps["onChange"];
  globalSearchInput: FiltersProps["globalSearchInput"];
  onSearchInputChange: FiltersProps["onSearchInputChange"];
  globalLocationInput: FiltersProps["globalLocationInput"];
  onLocationChange: FiltersProps["onLocationChange"];
  globalWorkType: FiltersProps["globalWorkType"];
  onWorkTypeChange: FiltersProps["onWorkTypeChange"];
  globalEmploymentType: FiltersProps["globalEmploymentType"];
  onEmploymentTypeChange: FiltersProps["onEmploymentTypeChange"];
  globalSalaryMin: FiltersProps["globalSalaryMin"];
  onSalaryMinChange: FiltersProps["onSalaryMinChange"];
  globalSortBy: FiltersProps["globalSortBy"];
  onSortByChange: FiltersProps["onSortByChange"];
  globalHideGhosts: FiltersProps["globalHideGhosts"];
  onHideGhostsChange: FiltersProps["onHideGhostsChange"];
  showSaveSearch: FiltersProps["showSaveSearch"];
  onSaveSearch: FiltersProps["onSaveSearch"];
  onSearch: FiltersProps["onSearch"];
  isSearching: ResultsProps["isSearching"];
  submittedQuery: ResultsProps["submittedQuery"];
  submittedLocation: ResultsProps["submittedLocation"];
  searchJobsList: ResultsProps["searchJobsList"];
  searchPagination: ResultsProps["searchPagination"];
  globalPage: ResultsProps["globalPage"];
  onGlobalPageChange: ResultsProps["onPageChange"];
  onViewSearchJob: ResultsProps["onView"];
  onImportSearchJob: ResultsProps["onImport"];
  importing: ResultsProps["importing"];
  onStillHiringSearch: ResultsProps["onStillHiring"];
  isFeedPending: FeedProps["isFeedPending"];
  feedJobs: FeedProps["feedJobs"];
  feedPagination: FeedProps["feedPagination"];
  feedPage: FeedProps["feedPage"];
  onFeedPageChange: FeedProps["onPageChange"];
  onViewFeedJob: FeedProps["onView"];
  onImportFeedJob: FeedProps["onImport"];
  onStillHiringFeed: FeedProps["onStillHiring"];
  analyticsData: QualityProps["analyticsData"];
  verifying: QualityProps["verifying"];
  onVerifyLinks: QualityProps["onVerifyLinks"];
  onRegisterSource: QualityProps["onRegisterSource"];
  onTrustOverride: QualityProps["onTrustOverride"];
}

/**
 * JobsPage global-tab assembly. Presentational composition of the nine
 * already-extracted global-search pieces (alerts + crawler + saved +
 * watches + sub-tabs + filters + results + feed + quality). State and
 * mutations stay in the page; this owns only the tab's layout shell.
 */
export function GlobalSearchWorkspace({
  alerts,
  dismissingAll,
  onDismissAll,
  onViewAlert,
  onDismissAlert,
  onImportAlert,
  ingestUrlInput,
  onIngestUrlChange,
  ingesting,
  onIngestSubmit,
  savedSearches,
  onRunSavedSearch,
  onToggleSavedSearchAlerts,
  onDeleteSavedSearch,
  watches,
  newWatchValue,
  onNewWatchValueChange,
  newWatchType,
  onNewWatchTypeChange,
  creatingWatch,
  onCreateWatch,
  onToggleWatch,
  onDeleteWatch,
  globalSubTab,
  onSubTabChange,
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
  isSearching,
  submittedQuery,
  submittedLocation,
  searchJobsList,
  searchPagination,
  globalPage,
  onGlobalPageChange,
  onViewSearchJob,
  onImportSearchJob,
  importing,
  onStillHiringSearch,
  isFeedPending,
  feedJobs,
  feedPagination,
  feedPage,
  onFeedPageChange,
  onViewFeedJob,
  onImportFeedJob,
  onStillHiringFeed,
  analyticsData,
  verifying,
  onVerifyLinks,
  onRegisterSource,
  onTrustOverride,
}: GlobalSearchWorkspaceProps) {
  return (
    <div className="space-y-6">
      {/* Global Search Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold">Global Job Search</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Discover, crawl, and index job postings across public careers web
            pages.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: URL Crawling & Saved Searches */}
        <div className="space-y-4">
          {/* Job Match Alerts (extracted: MatchAlertsPanel) */}
          <MatchAlertsPanel
            alerts={alerts}
            dismissingAll={dismissingAll}
            onDismissAll={onDismissAll}
            onView={onViewAlert}
            onDismiss={onDismissAlert}
            onImport={onImportAlert}
          />

          {/* Crawler Form (extracted: CrawlerForm) */}
          <CrawlerForm
            ingestUrlInput={ingestUrlInput}
            onIngestUrlChange={onIngestUrlChange}
            pending={ingesting}
            onSubmit={onIngestSubmit}
          />

          {/* Saved Alert criteria (extracted: SavedSearchesPanel) */}
          <SavedSearchesPanel
            savedSearches={savedSearches}
            onRunSearch={onRunSavedSearch}
            onToggleAlerts={onToggleSavedSearchAlerts}
            onDelete={onDeleteSavedSearch}
          />

          {/* Keyword Watches Panel (extracted: WatchesPanel) */}
          <WatchesPanel
            watches={watches}
            newWatchValue={newWatchValue}
            onNewWatchValueChange={onNewWatchValueChange}
            newWatchType={newWatchType}
            onNewWatchTypeChange={onNewWatchTypeChange}
            creating={creatingWatch}
            onCreate={onCreateWatch}
            onToggle={onToggleWatch}
            onDelete={onDeleteWatch}
          />
        </div>

        {/* Right Column: Keyword Search & Filter results */}
        <div className="lg:col-span-2 space-y-4">
          {/* Discover Feed vs Search Index Sub-tabs (extracted: DiscoverSubTabs) */}
          <DiscoverSubTabs
            globalSubTab={globalSubTab}
            onChange={onSubTabChange}
          />

          {globalSubTab === "search" && (
            <>
              {/* Query filters (extracted: GlobalSearchFilters) */}
              <GlobalSearchFilters
                globalSearchInput={globalSearchInput}
                onSearchInputChange={onSearchInputChange}
                globalLocationInput={globalLocationInput}
                onLocationChange={onLocationChange}
                globalWorkType={globalWorkType}
                onWorkTypeChange={onWorkTypeChange}
                globalEmploymentType={globalEmploymentType}
                onEmploymentTypeChange={onEmploymentTypeChange}
                globalSalaryMin={globalSalaryMin}
                onSalaryMinChange={onSalaryMinChange}
                globalSortBy={globalSortBy}
                onSortByChange={onSortByChange}
                globalHideGhosts={globalHideGhosts}
                onHideGhostsChange={onHideGhostsChange}
                showSaveSearch={showSaveSearch}
                onSaveSearch={onSaveSearch}
                onSearch={onSearch}
              />

              {/* Crawled Results Feed (extracted: SearchResultsList) */}
              <SearchResultsList
                isSearching={isSearching}
                submittedQuery={submittedQuery}
                submittedLocation={submittedLocation}
                searchJobsList={searchJobsList}
                searchPagination={searchPagination}
                globalPage={globalPage}
                onPageChange={onGlobalPageChange}
                onView={onViewSearchJob}
                onImport={onImportSearchJob}
                importing={importing}
                onStillHiring={onStillHiringSearch}
              />
            </>
          )}

          {globalSubTab === "feed" && (
            <CuratedFeedList
              isFeedPending={isFeedPending}
              feedJobs={feedJobs}
              feedPagination={feedPagination}
              feedPage={feedPage}
              onPageChange={onFeedPageChange}
              onView={onViewFeedJob}
              onImport={onImportFeedJob}
              importing={importing}
              onStillHiring={onStillHiringFeed}
            />
          )}

          {globalSubTab === "quality" && (
            <QualityDashboard
              analyticsData={analyticsData}
              verifying={verifying}
              onVerifyLinks={onVerifyLinks}
              onRegisterSource={onRegisterSource}
              onTrustOverride={onTrustOverride}
            />
          )}
        </div>
      </div>
    </div>
  );
}
