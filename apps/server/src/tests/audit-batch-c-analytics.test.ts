import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
  afterEach,
  vi,
} from "vitest";
import mongoose from "mongoose";
import { connectTestDb, disconnectTestDb } from "./helpers/test-db.js";
import { CanonicalJob } from "../models/CanonicalJob.model.js";
import { JobInteractionLog } from "../models/JobInteractionLog.model.js";
import { AnalyticsService } from "../services/analytics.service.js";
import {
  trackSearchClick,
  submitFeedback,
} from "../controllers/analytics.controller.js";

process.env.NODE_ENV = "test";

/**
 * AUD-37 (audit 2026-12-31, Batch C): `logInteraction` must not swallow
 * failures and report false success. Invalid ids and DB errors now
 * propagate; the click/feedback controllers map malformed ids to 400
 * and every other failure to the existing static 500. Batch A dedup
 * semantics (repeats no-op, racing 11000 no-op) are preserved.
 */

const userId = new mongoose.Types.ObjectId().toString();
const INTERNAL_DETAIL =
  "db exploded at 169.254.169.254 (model=JobInteractionLog path=userId)";

interface Capture {
  status: number;
  body: any;
}

function capture() {
  const out: Capture = { status: 200, body: null };
  const res = {
    status: (code: number) => {
      out.status = code;
      return res;
    },
    json: (body: any) => {
      out.body = body;
      return res;
    },
  } as any;
  return { out, res };
}

async function makeJob(): Promise<string> {
  const job = await CanonicalJob.create({
    sourceName: "Acme (Greenhouse)",
    companyName: "Acme",
    jobTitle: "Engineer",
    location: "Remote",
    workType: "remote",
    description: "Body",
    dedupeKey: "acme_engineer_aud37",
    ghostRisk: 0.95,
    ghostReasons: ["listed 400 days"],
  });
  return String(job._id);
}

beforeAll(async () => {
  await connectTestDb();
});

afterAll(async () => {
  await disconnectTestDb();
});

beforeEach(async () => {
  await CanonicalJob.deleteMany({});
  await JobInteractionLog.deleteMany({});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("AUD-37 AnalyticsService.logInteraction error propagation", () => {
  it("rejects on a malformed canonicalJobId instead of swallowing", async () => {
    await expect(
      AnalyticsService.logInteraction(userId, "not-an-object-id", "click"),
    ).rejects.toBeInstanceOf(Error);
    await expect(
      AnalyticsService.logInteraction(userId, "not-an-object-id", "flag_spam"),
    ).rejects.toBeInstanceOf(Error);
    expect(await JobInteractionLog.countDocuments({})).toBe(0);
  });

  it("rejects on a DB failure instead of swallowing", async () => {
    const jobId = await makeJob();
    const spy = vi
      .spyOn(JobInteractionLog, "create")
      .mockRejectedValue(new Error(INTERNAL_DETAIL));

    await expect(
      AnalyticsService.logInteraction(userId, jobId, "click"),
    ).rejects.toThrow(INTERNAL_DETAIL);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("still treats a racing dedup duplicate (11000) as a no-op success", async () => {
    const jobId = await makeJob();
    const dup = Object.assign(new Error("E11000 duplicate key"), {
      code: 11000,
    });
    vi.spyOn(JobInteractionLog, "create").mockRejectedValue(dup);

    await expect(
      AnalyticsService.logInteraction(userId, jobId, "flag_spam"),
    ).resolves.toBeUndefined();
  });
});

describe("AUD-37 click/feedback controller error mapping", () => {
  it("trackSearchClick returns 400 INVALID_INPUT for a malformed id", async () => {
    const { out, res } = capture();

    await trackSearchClick(
      { user: { userId }, body: { canonicalJobId: "not-an-object-id" } } as any,
      res,
    );

    expect(out.status).toBe(400);
    expect(out.body.success).toBe(false);
    expect(out.body.error.code).toBe("INVALID_INPUT");
    expect(JSON.stringify(out.body)).not.toContain("not-an-object-id");
    expect(await JobInteractionLog.countDocuments({})).toBe(0);
  });

  it("submitFeedback returns 400 INVALID_INPUT for a malformed id", async () => {
    const { out, res } = capture();

    await submitFeedback(
      {
        user: { userId },
        body: {
          canonicalJobId: "not-an-object-id",
          interactionType: "flag_expired",
        },
      } as any,
      res,
    );

    expect(out.status).toBe(400);
    expect(out.body.success).toBe(false);
    expect(out.body.error.code).toBe("INVALID_INPUT");
    expect(JSON.stringify(out.body)).not.toContain("not-an-object-id");
    expect(await JobInteractionLog.countDocuments({})).toBe(0);
  });

  it("maps a propagated BSON/Cast id error to 400, not 500", async () => {
    let bsonError: Error | undefined;
    try {
      new mongoose.Types.ObjectId("bad");
    } catch (err) {
      bsonError = err as Error;
    }
    expect(bsonError?.name).toBe("BSONError");
    vi.spyOn(AnalyticsService, "logInteraction").mockRejectedValue(bsonError);

    const { out, res } = capture();
    await submitFeedback(
      {
        user: { userId },
        body: {
          canonicalJobId: new mongoose.Types.ObjectId().toString(),
          interactionType: "still_hiring",
        },
      } as any,
      res,
    );

    expect(out.status).toBe(400);
    expect(out.body.error.code).toBe("INVALID_INPUT");
    expect(JSON.stringify(out.body)).not.toContain("24 character");
  });

  it("keeps other service failures as a static 500 with no detail leak", async () => {
    vi.spyOn(AnalyticsService, "logInteraction").mockRejectedValue(
      new Error(INTERNAL_DETAIL),
    );

    const click = capture();
    await trackSearchClick(
      {
        user: { userId },
        body: { canonicalJobId: new mongoose.Types.ObjectId().toString() },
      } as any,
      click.res,
    );
    expect(click.out.status).toBe(500);
    expect(click.out.body.error.code).toBe("INTERNAL_ERROR");
    expect(click.out.body.error.message).toBe("Internal server error.");
    expect(JSON.stringify(click.out.body)).not.toContain(INTERNAL_DETAIL);
    expect(JSON.stringify(click.out.body)).not.toContain("169.254");

    const feedback = capture();
    await submitFeedback(
      {
        user: { userId },
        body: {
          canonicalJobId: new mongoose.Types.ObjectId().toString(),
          interactionType: "still_hiring",
        },
      } as any,
      feedback.res,
    );
    expect(feedback.out.status).toBe(500);
    expect(feedback.out.body.error.code).toBe("INTERNAL_ERROR");
    expect(JSON.stringify(feedback.out.body)).not.toContain(INTERNAL_DETAIL);
  });

  it("valid click and still_hiring feedback still succeed (Batch A semantics intact)", async () => {
    const jobId = await makeJob();

    const click = capture();
    await trackSearchClick(
      { user: { userId }, body: { canonicalJobId: jobId } } as any,
      click.res,
    );
    expect(click.out.status).toBe(200);
    expect(click.out.body.success).toBe(true);

    const feedback = capture();
    await submitFeedback(
      {
        user: { userId },
        body: { canonicalJobId: jobId, interactionType: "still_hiring" },
      } as any,
      feedback.res,
    );
    expect(feedback.out.status).toBe(200);
    expect(feedback.out.body.success).toBe(true);

    // still_hiring stays log-only: shared ghost risk untouched.
    const job = await CanonicalJob.findById(jobId).lean();
    expect(job?.ghostRisk).toBe(0.95);
    expect(job?.isActive).toBe(true);
    expect(
      await JobInteractionLog.countDocuments({ canonicalJobId: jobId }),
    ).toBe(2);
  });
});
