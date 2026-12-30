import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
  vi,
} from "vitest";
import { connectTestDb, disconnectTestDb } from "./helpers/test-db.js";
import { SourceRegistry } from "../models/SourceRegistry.model.js";
import {
  getPollState,
  startPollDueSources,
} from "../services/source-poller.service.js";

process.env.NODE_ENV = "test";

/**
 * Async poll contract (#21): startPollDueSources returns immediately,
 * a second start while running is a no-op, and completion lands in
 * getPollState (the GET /admin/poll-status read path).
 */
describe("async poll start/status (#21)", () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await SourceRegistry.deleteMany({ connectorType: { $ne: null } });
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await disconnectTestDb();
  });

  it("starts once, refuses a concurrent second start, then records the summary", async () => {
    await SourceRegistry.create({
      name: "Acme (Greenhouse)",
      sourceType: "api_connector",
      connectorType: "greenhouse",
      companyId: "acme",
      baseUrl: "https://boards-api.greenhouse.io",
      crawlFrequency: 360,
      extractionStrategy: "manual_input",
      trustScore: 0.5,
      isEnabled: true,
      lastPolledAt: new Date(0),
    });

    let releaseFetch!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseFetch = resolve;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: unknown, init?: { signal?: AbortSignal }) => {
        await gate;
        if (init?.signal?.aborted) throw init.signal.reason;
        return {
          ok: true,
          status: 200,
          json: async () => ({ jobs: [] }),
          headers: new Headers(),
        } as unknown as Response;
      }) as unknown as typeof fetch,
    );

    const first = startPollDueSources();
    expect(first.started).toBe(true);
    expect(getPollState().running).toBe(true);

    const second = startPollDueSources();
    expect(second.started).toBe(false);

    releaseFetch();
    await vi.waitFor(
      () => {
        expect(getPollState().running).toBe(false);
      },
      { timeout: 10_000 },
    );
    const state = getPollState();
    expect(state.finishedAt).not.toBeNull();
    expect(state.lastError).toBeNull();
    expect(state.summary?.due).toBe(1);
    expect(state.summary?.polled).toBe(1);
  });
});
