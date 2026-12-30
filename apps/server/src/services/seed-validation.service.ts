/**
 * Seed-candidate board validation (#21 scale-up).
 *
 * A companyId only enters data/seed-companies.json after its public
 * list endpoint answers 200 with a jobs array. Dead tokens are the
 * norm when expanding by slug-guessing (wrong platform, renamed,
 * acquired boards), so classification is a pure function pinned by
 * tests; the network sweep lives in scripts/validate-seed.ts.
 */

export type BoardConnectorType = "greenhouse" | "lever" | "ashby" | "remoteok";

export interface SeedCandidate {
  name: string;
  connectorType: BoardConnectorType;
  companyId: string;
}

export type BoardClassification = "verified" | "verified-empty" | "dead";

export interface BoardVerdict {
  classification: BoardClassification;
  jobCount: number;
  reason?: string;
}

export function boardListUrl(
  type: BoardConnectorType,
  companyId: string,
): string {
  const id = encodeURIComponent(companyId);
  switch (type) {
    case "greenhouse":
      return `https://boards-api.greenhouse.io/v1/boards/${id}/jobs`;
    case "lever":
      return `https://api.lever.co/v0/postings/${id}?mode=json`;
    case "ashby":
      return `https://api.ashbyhq.com/posting-api/job-board/${id}?includeCompensation=false`;
    case "remoteok":
      return "https://remoteok.com/api";
  }
}

/**
 * Classify a list-endpoint response. verified = 200 with a jobs array
 * (jobCount may be 0 for a live but currently-empty board);
 * verified-empty is kept distinct for reporting; anything else dead.
 */
export function classifyBoardResponse(
  type: BoardConnectorType,
  status: number,
  payload: unknown,
): BoardVerdict {
  if (status !== 200) {
    return { classification: "dead", jobCount: 0, reason: `HTTP ${status}` };
  }
  let jobs: unknown[] | undefined;
  if (type === "lever" || type === "remoteok") {
    jobs = Array.isArray(payload) ? payload : undefined;
  } else if (
    payload &&
    typeof payload === "object" &&
    Array.isArray((payload as { jobs?: unknown }).jobs)
  ) {
    jobs = (payload as { jobs: unknown[] }).jobs;
  }
  if (!jobs) {
    return {
      classification: "dead",
      jobCount: 0,
      reason: "200 but no jobs array in payload",
    };
  }
  return {
    classification: jobs.length > 0 ? "verified" : "verified-empty",
    jobCount: jobs.length,
  };
}

export interface BoardValidationResult extends BoardVerdict {
  candidate: SeedCandidate;
  status: number;
  latencyMs: number;
}

export async function validateBoardCandidate(
  candidate: SeedCandidate,
  fetchFn: typeof fetch = fetch,
): Promise<BoardValidationResult> {
  const started = Date.now();
  const url = boardListUrl(candidate.connectorType, candidate.companyId);
  try {
    const res = await fetchFn(url, {
      signal: AbortSignal.timeout(10_000),
      headers: { "User-Agent": "JobTailor-SeedValidator/1.0" },
    });
    const payload = await res.json().catch(() => undefined);
    const verdict = classifyBoardResponse(
      candidate.connectorType,
      res.status,
      payload,
    );
    return {
      ...verdict,
      candidate,
      status: res.status,
      latencyMs: Date.now() - started,
    };
  } catch (err) {
    return {
      classification: "dead",
      jobCount: 0,
      reason: err instanceof Error ? err.message : String(err),
      candidate,
      status: 0,
      latencyMs: Date.now() - started,
    };
  }
}

/** Drop candidates already seeded (same connectorType + companyId). */
export function dedupeCandidates(
  candidates: SeedCandidate[],
  existing: SeedCandidate[],
): SeedCandidate[] {
  const seen = new Set(
    existing.map((c) => `${c.connectorType}:${c.companyId.toLowerCase()}`),
  );
  const out: SeedCandidate[] = [];
  for (const c of candidates) {
    const key = `${c.connectorType}:${c.companyId.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(c);
  }
  return out;
}
