import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import mongoose from "mongoose";
import { CanonicalJob } from "../models/CanonicalJob.model.js";
import { Profile } from "../models/Profile.model.js";
import { Watch } from "../models/Watch.model.js";
import { Job } from "../models/Job.model.js";
import { FeedService } from "../services/feed.service.js";
import { connectTestDb, disconnectTestDb } from "./helpers/test-db.js";

process.env.NODE_ENV = "test";

/**
 * AUD-24: the personalized feed must bound its candidate set at 500
 * newest-first (mirroring SearchService) instead of loading and
 * scoring the entire active corpus per request. The oldest job here
 * would rank first uncapped (title-watch + skill match), so its
 * absence from the feed proves the DB-side sort+limit is in effect.
 */
describe("feed candidate cap (AUD-24)", () => {
  beforeAll(async () => {
    await connectTestDb();
  });
  afterAll(async () => {
    await disconnectTestDb();
  });

  beforeEach(async () => {
    await CanonicalJob.deleteMany({});
    await Profile.deleteMany({});
    await Watch.deleteMany({});
    await Job.deleteMany({});
  });

  it("bounds candidates to the 500 newest jobs and excludes the older high scorer", async () => {
    const userId = new mongoose.Types.ObjectId();
    await Profile.create({
      userId,
      summary: "React developer",
      skills: [
        {
          name: "React",
          category: "frontend",
          yearsOfExperience: 3,
          proficiency: "advanced",
          isHighlighted: true,
        },
      ],
      experience: [],
      projects: [],
      education: [],
      certifications: [],
    });
    await Watch.create({
      userId,
      type: "title",
      value: "React Engineer",
      isEnabled: true,
    });

    const now = new Date();
    await CanonicalJob.create({
      sourceName: "Old Source",
      companyName: "OldCo",
      jobTitle: "React Engineer",
      location: "Remote",
      workType: "remote",
      description: "An old React role.",
      dedupeKey: "old-react-engineer",
      postedDate: now,
      lastSeenAt: new Date("2020-01-01T00:00:00.000Z"),
      isActive: true,
    });

    await CanonicalJob.insertMany(
      Array.from({ length: 500 }, (_, i) => ({
        sourceName: "New Source",
        companyName: `Co${i}`,
        jobTitle: `Other Role ${i}`,
        location: "Remote",
        workType: "remote",
        description: "A generic newer role.",
        dedupeKey: `newer-role-${i}`,
        postedDate: now,
        lastSeenAt: now,
        isActive: true,
      })),
    );

    const result = await FeedService.getPersonalizedFeed(
      userId.toString(),
      1,
      20,
    );

    expect(result.pagination.total).toBe(500);
    expect(result.feed).toHaveLength(20);
    const titles = result.feed.map((job) => job.jobTitle);
    expect(titles).not.toContain("React Engineer");
    expect(titles.every((title) => title.startsWith("Other Role"))).toBe(true);
  });

  it("keeps scoring and pagination unchanged for a corpus under the cap", async () => {
    const userId = new mongoose.Types.ObjectId();
    await Watch.create({
      userId,
      type: "company",
      value: "watchedco",
      isEnabled: true,
    });
    const now = new Date();
    await CanonicalJob.insertMany([
      {
        sourceName: "S",
        companyName: "WatchedCo",
        jobTitle: "Platform Engineer",
        location: "Remote",
        workType: "remote",
        description: "Platform role.",
        dedupeKey: "small-watched",
        postedDate: now,
        lastSeenAt: now,
        isActive: true,
      },
      {
        sourceName: "S",
        companyName: "PlainCo",
        jobTitle: "Support Engineer",
        location: "Remote",
        workType: "remote",
        description: "Support role.",
        dedupeKey: "small-plain",
        postedDate: now,
        lastSeenAt: now,
        isActive: true,
      },
    ]);

    const page1 = await FeedService.getPersonalizedFeed(
      userId.toString(),
      1,
      1,
    );
    const page2 = await FeedService.getPersonalizedFeed(
      userId.toString(),
      2,
      1,
    );

    expect(page1.pagination).toEqual({ total: 2, page: 1, pages: 2, limit: 1 });
    expect(page1.feed[0].companyName).toBe("WatchedCo");
    expect(page1.feed[0].isWatchMatch).toBe(true);
    expect(page2.feed[0].companyName).toBe("PlainCo");
  });
});
