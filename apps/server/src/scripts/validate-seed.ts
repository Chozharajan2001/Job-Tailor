/**
 * Seed validation sweep (#21): verifies candidate company tokens
 * against the live public board APIs and merges the verified ones
 * into data/seed-companies.json. Run from apps/server:
 *   npx tsx src/scripts/validate-seed.ts [--dry-run]
 * Candidates come from data/seed-candidates.json. Dead tokens are
 * reported, never seeded. Polite concurrency (5) mirrors the poller.
 */
import { readFileSync, writeFileSync } from "fs";
import { fileURLToPath } from "url";
import { runWithConcurrency } from "../services/source-poller.util.js";
import {
  dedupeCandidates,
  validateBoardCandidate,
  type SeedCandidate,
} from "../services/seed-validation.service.js";

const SEED_PATH = fileURLToPath(
  new URL("../../../../data/seed-companies.json", import.meta.url),
);
const CANDIDATES_PATH = fileURLToPath(
  new URL("../../../../data/seed-candidates.json", import.meta.url),
);

async function main(): Promise<void> {
  const dryRun = process.argv.includes("--dry-run");
  const existing = (JSON.parse(readFileSync(SEED_PATH, "utf8")).items ??
    []) as SeedCandidate[];
  const candidates = (JSON.parse(readFileSync(CANDIDATES_PATH, "utf8")).items ??
    []) as SeedCandidate[];

  const fresh = dedupeCandidates(candidates, existing);
  console.log(
    `existing=${existing.length} candidates=${candidates.length} toValidate=${fresh.length}`,
  );

  const startedAt = Date.now();
  const results = await runWithConcurrency(fresh, 5, (c) =>
    validateBoardCandidate(c),
  );
  const elapsedMs = Date.now() - startedAt;

  const verified = results.filter((r) => r.classification !== "dead");
  const dead = results.filter((r) => r.classification === "dead");
  const latencies = results.map((r) => r.latencyMs).sort((x, y) => x - y);
  const p95 = latencies[Math.floor(latencies.length * 0.95)] ?? 0;

  console.log(
    `validated=${results.length} verified=${verified.length} (emptyBoards=${verified.filter((r) => r.classification === "verified-empty").length}) dead=${dead.length} wallMs=${elapsedMs} p95ListMs=${p95}`,
  );
  for (const r of dead) {
    console.log(
      `DEAD ${r.candidate.connectorType}:${r.candidate.companyId} status=${r.status} reason=${r.reason ?? ""}`,
    );
  }

  if (!dryRun) {
    const merged = [
      ...existing,
      ...verified.map((r) => ({
        name: r.candidate.name,
        connectorType: r.candidate.connectorType,
        companyId: r.candidate.companyId,
      })),
    ];
    writeFileSync(SEED_PATH, JSON.stringify({ items: merged }, null, 2) + "\n");
    console.log(`wrote ${merged.length} total sources to seed-companies.json`);
  } else {
    console.log("dry-run: seed file unchanged");
  }
}

void main();
