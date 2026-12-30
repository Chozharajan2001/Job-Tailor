interface VerificationStates {
  verified?: number;
  unverified?: number;
  failed?: number;
  suspicious?: number;
}

interface TopQuery {
  query: string;
  count: number;
}

interface SourceHealth {
  _id: string;
  name: string;
  baseUrl: string;
  sourceType: string;
  ghostTagged?: number;
  trustScore: number;
  isEnabled?: boolean;
  lastPolledAt?: string | null;
  errorCount?: number;
  lastError?: string | null;
  states?: { verified?: number; failed?: number; suspicious?: number };
}

interface QualityData {
  totalQueries: number;
  ctr: number;
  clicks: number;
  importRate: number;
  imports: number;
  verificationStates?: VerificationStates;
  topQueries?: TopQuery[];
  sourceHealth?: SourceHealth[];
}

interface QualityDashboardProps {
  analyticsData: QualityData | null;
  verifying: boolean;
  onVerifyLinks: () => void;
  onRegisterSource: () => void;
  onTrustOverride: (args: { id: string; trustScore: number }) => void;
}

/**
 * JobsPage Quality tab extraction — search quality & ingestion dashboard.
 * Presentational: all data arrives via analyticsData, all effects leave
 * through callbacks. Same markup as the inline version it replaces.
 */
export function QualityDashboard({
  analyticsData,
  verifying,
  onVerifyLinks,
  onRegisterSource,
  onTrustOverride,
}: QualityDashboardProps) {
  return (
    <div className="space-y-4">
      {/* Quality Dashboard Header */}
      <div className="bg-white border rounded-xl p-5 shadow-sm flex justify-between items-center">
        <div>
          <h3 className="font-bold text-base text-gray-900">
            📊 Search Quality & Ingestion Dashboard
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Monitor source trust scores, URL verification states, and user
            search engagement analytics.
          </p>
        </div>
        <button
          disabled={verifying}
          onClick={onVerifyLinks}
          className="px-3.5 py-2 bg-primary text-white hover:bg-primary-dark text-xs font-bold rounded-lg shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          🔄 {verifying ? "Verifying Links..." : "Verify Links Now"}
        </button>
      </div>

      {!analyticsData ? (
        <div className="py-12 bg-white border rounded-xl shadow-sm flex flex-col items-center justify-center space-y-2 text-muted-foreground text-sm">
          <div className="animate-spin w-6 h-6 border-2 border-primary border-t-transparent rounded-full" />
          <span>Loading analytics metrics...</span>
        </div>
      ) : (
        <>
          {/* Metrics Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border rounded-xl p-4 shadow-sm">
              <span className="text-xs text-muted-foreground font-semibold">
                Total Queries Logged
              </span>
              <div className="text-2xl font-bold text-gray-900 mt-1">
                {analyticsData.totalQueries}
              </div>
            </div>
            <div className="bg-white border rounded-xl p-4 shadow-sm">
              <span className="text-xs text-muted-foreground font-semibold">
                Click-Through Rate (CTR)
              </span>
              <div className="text-2xl font-bold text-gray-900 mt-1">
                {(analyticsData.ctr * 100).toFixed(1)}%
              </div>
              <span className="text-[10px] text-muted-foreground">
                ({analyticsData.clicks} clicks)
              </span>
            </div>
            <div className="bg-white border rounded-xl p-4 shadow-sm">
              <span className="text-xs text-muted-foreground font-semibold">
                Import Conversion Rate
              </span>
              <div className="text-2xl font-bold text-gray-900 mt-1">
                {(analyticsData.importRate * 100).toFixed(1)}%
              </div>
              <span className="text-[10px] text-muted-foreground">
                ({analyticsData.imports} imports)
              </span>
            </div>
          </div>

          {/* State Breakdown & Top Queries */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Verification States breakdown */}
            <div className="bg-white border rounded-xl p-5 shadow-sm space-y-3">
              <h4 className="font-bold text-sm text-gray-900 border-b pb-2">
                📋 Ingestion Verification Breakdown
              </h4>
              <div className="space-y-3 text-xs">
                <div>
                  <div className="flex justify-between font-semibold mb-1">
                    <span className="text-emerald-700">
                      Verified Active Links
                    </span>
                    <span>
                      {analyticsData.verificationStates?.verified || 0}
                    </span>
                  </div>
                  <div className="w-full bg-gray-150 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-emerald-500 h-full rounded-full"
                      style={{
                        width: `${((analyticsData.verificationStates?.verified || 0) / Math.max(1, (analyticsData.verificationStates?.verified || 0) + (analyticsData.verificationStates?.unverified || 0) + (analyticsData.verificationStates?.failed || 0) + (analyticsData.verificationStates?.suspicious || 0))) * 100}%`,
                      }}
                    ></div>
                  </div>
                </div>
                <div>
                  <div className="flex justify-between font-semibold mb-1">
                    <span className="text-gray-600">
                      Unverified / New Ingestion
                    </span>
                    <span>
                      {analyticsData.verificationStates?.unverified || 0}
                    </span>
                  </div>
                  <div className="w-full bg-gray-150 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-gray-400 h-full rounded-full"
                      style={{
                        width: `${((analyticsData.verificationStates?.unverified || 0) / Math.max(1, (analyticsData.verificationStates?.verified || 0) + (analyticsData.verificationStates?.unverified || 0) + (analyticsData.verificationStates?.failed || 0) + (analyticsData.verificationStates?.suspicious || 0))) * 100}%`,
                      }}
                    ></div>
                  </div>
                </div>
                <div>
                  <div className="flex justify-between font-semibold mb-1">
                    <span className="text-red-700">
                      Failed / Dead Links (404/Redirect)
                    </span>
                    <span>{analyticsData.verificationStates?.failed || 0}</span>
                  </div>
                  <div className="w-full bg-gray-150 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-red-500 h-full rounded-full"
                      style={{
                        width: `${((analyticsData.verificationStates?.failed || 0) / Math.max(1, (analyticsData.verificationStates?.verified || 0) + (analyticsData.verificationStates?.unverified || 0) + (analyticsData.verificationStates?.failed || 0) + (analyticsData.verificationStates?.suspicious || 0))) * 100}%`,
                      }}
                    ></div>
                  </div>
                </div>
                <div>
                  <div className="flex justify-between font-semibold mb-1">
                    <span className="text-amber-700">
                      Suspicious / User Spam Reports
                    </span>
                    <span>
                      {analyticsData.verificationStates?.suspicious || 0}
                    </span>
                  </div>
                  <div className="w-full bg-gray-150 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-amber-500 h-full rounded-full"
                      style={{
                        width: `${((analyticsData.verificationStates?.suspicious || 0) / Math.max(1, (analyticsData.verificationStates?.verified || 0) + (analyticsData.verificationStates?.unverified || 0) + (analyticsData.verificationStates?.failed || 0) + (analyticsData.verificationStates?.suspicious || 0))) * 100}%`,
                      }}
                    ></div>
                  </div>
                </div>
              </div>
            </div>

            {/* Top search terms */}
            <div className="bg-white border rounded-xl p-5 shadow-sm space-y-3">
              <h4 className="font-bold text-sm text-gray-900 border-b pb-2">
                🔥 Top Search Queries
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-gray-700">
                  <thead>
                    <tr className="border-b text-gray-400 font-semibold">
                      <th className="py-2">Search Query</th>
                      <th className="py-2 text-right">Query Frequency</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analyticsData.topQueries?.length === 0 ? (
                      <tr>
                        <td
                          colSpan={2}
                          className="py-4 text-center text-muted-foreground"
                        >
                          No search query logs recorded yet.
                        </td>
                      </tr>
                    ) : (
                      analyticsData.topQueries?.map((q, i) => (
                        <tr key={i} className="border-b hover:bg-gray-50/50">
                          <td className="py-2 font-mono text-gray-900">
                            "{q.query}"
                          </td>
                          <td className="py-2 text-right font-bold text-primary">
                            {q.count}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Source Registries Health Audit */}
          <div className="bg-white border rounded-xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b pb-2">
              <h4 className="font-bold text-sm text-gray-900">
                🔌 Job Source Health & Trust Matrix
              </h4>
              <button
                onClick={onRegisterSource}
                className="text-xs bg-primary/10 text-primary hover:bg-primary/20 px-2.5 py-1 rounded font-semibold cursor-pointer transition-colors"
              >
                + Register Source
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-gray-700 min-w-[600px]">
                <thead>
                  <tr className="border-b text-gray-400 font-semibold bg-gray-50/30">
                    <th className="py-3 px-3">Source Name</th>
                    <th className="py-3 px-3">Type</th>
                    <th className="py-3 px-3">Likely stale</th>
                    <th className="py-3 px-3">Dynamic Trust Score</th>
                    <th className="py-3 px-3">
                      Verified / Failed / Suspicious
                    </th>
                    <th className="py-3 px-3 text-right">
                      Manual Trust Override
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {analyticsData.sourceHealth?.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-4 text-center text-muted-foreground"
                      >
                        No ingestion sources registered.
                      </td>
                    </tr>
                  ) : (
                    analyticsData.sourceHealth?.map((src) => (
                      <tr
                        key={src._id}
                        className="border-b hover:bg-gray-50/50"
                      >
                        <td className="py-3 px-3">
                          <div className="font-bold text-gray-900">
                            {src.name}
                          </div>
                          <div className="text-[10px] text-muted-foreground font-mono">
                            {src.baseUrl}
                          </div>
                          <div className="text-[10px] text-muted-foreground">
                            {src.isEnabled === false ? (
                              <span className="text-red-600 font-semibold">
                                Disabled ?{" "}
                              </span>
                            ) : null}
                            {src.lastPolledAt
                              ? `Last polled ${new Date(src.lastPolledAt).toLocaleDateString()}`
                              : "Never polled"}
                            {src.errorCount
                              ? ` ? ${src.errorCount} error${src.errorCount === 1 ? "" : "s"}`
                              : ""}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${src.sourceType === "manual_paste" ? "bg-indigo-50 text-indigo-700 border border-indigo-200" : "bg-sky-50 text-sky-700 border border-sky-200"}`}
                          >
                            {src.sourceType === "manual_paste"
                              ? "Paste"
                              : "Crawler"}
                          </span>
                        </td>
                        <td className="py-3 px-3">{src.ghostTagged ?? 0}</td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-1.5">
                            <div className="font-mono font-bold text-sm">
                              {src.trustScore.toFixed(2)}
                            </div>
                            <div className="w-12 bg-gray-150 h-1.5 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${src.trustScore >= 0.7 ? "bg-emerald-500" : src.trustScore >= 0.4 ? "bg-amber-500" : "bg-red-500"}`}
                                style={{
                                  width: `${src.trustScore * 100}%`,
                                }}
                              ></div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2">
                            <span
                              className="text-emerald-700 font-bold"
                              title="Verified"
                            >
                              {src.states?.verified || 0}V
                            </span>
                            <span className="text-gray-400 font-medium">/</span>
                            <span
                              className="text-red-700 font-bold"
                              title="Failed"
                            >
                              {src.states?.failed || 0}F
                            </span>
                            <span className="text-gray-400 font-medium">/</span>
                            <span
                              className="text-amber-700 font-bold"
                              title="Suspicious"
                            >
                              {src.states?.suspicious || 0}S
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              step="0.05"
                              min="0"
                              max="1"
                              placeholder={src.trustScore.toFixed(2)}
                              defaultValue={src.trustScore.toFixed(2)}
                              aria-label={`Trust override for ${src.name}`}
                              onBlur={(e) => {
                                const score = parseFloat(e.target.value);
                                if (
                                  !isNaN(score) &&
                                  score >= 0 &&
                                  score <= 1 &&
                                  Math.abs(score - src.trustScore) > 0.001
                                ) {
                                  onTrustOverride({
                                    id: src._id,
                                    trustScore: score,
                                  });
                                }
                              }}
                              className="w-14 px-1.5 py-1 border rounded text-right text-xs focus:ring-1 focus:ring-primary focus:outline-none"
                            />
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
