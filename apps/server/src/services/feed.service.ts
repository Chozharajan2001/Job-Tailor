import { CanonicalJob } from "../models/CanonicalJob.model.js";
import { Profile } from "../models/Profile.model.js";
import { Watch } from "../models/Watch.model.js";
import { Job } from "../models/Job.model.js";
import { escapeRegex } from "../utils/skill-matcher.js";

/**
 * Upper bound on documents pulled into memory for feed scoring
 * (AUD-24). Mirrors SearchService SCORING_CANDIDATE_CAP: candidates are
 * taken newest-first (lastSeenAt desc) so scoring stays O(cap) instead
 * of O(collection) while fresh jobs (the useful ones) are always
 * included. For corpora at or below the cap, scoring, response shape
 * and in-memory pagination of the RESULT are unchanged.
 */
const FEED_CANDIDATE_CAP = 500;
/**
 * Fields the feed response actually carries to consumers (client feed
 * list/detail/import payload and the email digest): every scoring
 * input plus those display fields. Heavy/unused stored fields
 * (rawHtmlSnapshot, verification bookkeeping, hashes) stay in Mongo.
 */
const FEED_JOB_SELECT =
  "jobTitle companyName description location workType employmentType salaryRange " +
  "sourceName sourceUrl applyUrl postedDate structuredJD firstSeenAt lastSeenAt createdAt " +
  "ghostRisk ghostReasons userGhostVerdict sourceId";

export class FeedService {
  /**
   * Generates a personalized job feed for the user based on profile skills and active watches.
   * Excludes jobs already imported into the user's tracker.
   */
  static async getPersonalizedFeed(userId: string, page = 1, limit = 20) {
    // 1. Fetch user's profile, active watches, and tracker jobs
    const [profile, watches, userJobs] = await Promise.all([
      Profile.findOne({ userId }).select("skills").lean().exec(),
      Watch.find({ userId, isEnabled: true })
        .select("type value")
        .lean()
        .exec(),
      Job.find({ userId }).select("jobLink jobTitle companyName").lean().exec(),
    ]);

    const userSkills = profile?.skills
      ? profile.skills.map((s: any) => s.name.toLowerCase().trim())
      : [];

    const companyWatches = watches
      .filter((w) => w.type === "company")
      .map((w) => w.value.toLowerCase().trim());

    const titleWatches = watches
      .filter((w) => w.type === "title")
      .map((w) => w.value.toLowerCase().trim());

    // Precompile skill/watch regexes ONCE per request (AUD-24): the job
    // loop below reuses these instead of recompiling per job. No /g flag,
    // so RegExp.test() carries no lastIndex state between jobs.
    const skillMatchers = userSkills.map((skill) => ({
      skill,
      regex: new RegExp(`\\b${escapeRegex(skill)}\\b`, "i"),
    }));
    const titleWatchRegexes = titleWatches.map(
      (title) => new RegExp(`\\b${escapeRegex(title)}\\b`, "i"),
    );

    // 2. Map imported jobs to exclude
    const importedUrls = new Set<string>();
    const importedKeys = new Set<string>();

    for (const uj of userJobs) {
      if (uj.jobLink) {
        importedUrls.add(uj.jobLink.trim().toLowerCase());
      }
      const titleClean = (uj.jobTitle || "").trim().toLowerCase();
      const companyClean = (uj.companyName || "").trim().toLowerCase();
      if (titleClean && companyClean) {
        importedKeys.add(`${companyClean}_${titleClean}`);
      }
    }

    // 3. Fetch a bounded, newest-first candidate set (AUD-24, mirroring
    // SearchService): DB-side sort + limit + field select, and populate
    // only the source field scoring reads (trustScore). Response
    // consumers use the canonical job's own `sourceName`, never other
    // SourceRegistry fields on the populated `sourceId`.
    const activeJobs = await CanonicalJob.find({
      isActive: true,
      verificationState: { $nin: ["failed", "suspicious"] },
    })
      .select(FEED_JOB_SELECT)
      .populate({ path: "sourceId", select: "trustScore" })
      .sort({ lastSeenAt: -1 })
      .limit(FEED_CANDIDATE_CAP)
      .lean()
      .exec();

    // 4. Filter and score jobs
    const scoredFeed = activeJobs
      .filter((job: any) => {
        // Exclude if already imported
        const applyUrlLower = (job.applyUrl || "").trim().toLowerCase();
        const sourceUrlLower = (job.sourceUrl || "").trim().toLowerCase();

        if (
          importedUrls.has(applyUrlLower) ||
          (sourceUrlLower && importedUrls.has(sourceUrlLower))
        ) {
          return false;
        }

        const titleLower = (job.jobTitle || "").trim().toLowerCase();
        const companyLower = (job.companyName || "").trim().toLowerCase();
        const key = `${companyLower}_${titleLower}`;
        if (importedKeys.has(key)) {
          return false;
        }

        return true;
      })
      .map((job: any) => {
        let score = 0;
        const titleLower = (job.jobTitle || "").toLowerCase();
        const companyLower = (job.companyName || "").toLowerCase();
        const descLower = (job.description || "").toLowerCase();

        // A. Watches Boost
        let watchMatched = false;
        // Company Watches (substring matching)
        for (const company of companyWatches) {
          if (companyLower.includes(company)) {
            score += 200;
            watchMatched = true;
          }
        }
        // Title Watches (regex matching using word boundary)
        for (const regex of titleWatchRegexes) {
          if (regex.test(titleLower)) {
            score += 150;
            watchMatched = true;
          }
        }

        // B. Profile Skills Boost (consistent with SearchService ranking)
        let skillsMatchedCount = 0;
        if (skillMatchers.length > 0) {
          for (const { skill, regex: skillRegex } of skillMatchers) {
            const inTitle = skillRegex.test(titleLower);
            const inDesc = skillRegex.test(descLower);
            const inRequiredSkills = job.structuredJD?.requiredSkills?.some(
              (s: string) => s.toLowerCase().trim() === skill,
            );

            if (inTitle) {
              score += 15;
              skillsMatchedCount++;
            } else if (inRequiredSkills) {
              score += 10;
              skillsMatchedCount++;
            } else if (inDesc) {
              score += 5;
              skillsMatchedCount++;
            }
          }
        }

        // C. Freshness boost (up to 30 points decay)
        const postedDate = job.postedDate || job.createdAt || new Date();
        const ageInMs = Date.now() - new Date(postedDate).getTime();
        const ageInDays = Math.max(0, ageInMs / (24 * 60 * 60 * 1000));
        if (ageInDays < 30) {
          score += 30 - ageInDays;
        }

        // D. Source trust boost
        const sourceRegistry = job.sourceId;
        if (sourceRegistry && typeof sourceRegistry.trustScore === "number") {
          score += sourceRegistry.trustScore * 10;
        }

        // E. Ghost demotion — same advisory multiplier as search, so the
        // planned #6 digest inherits it instead of re-deriving it.
        const ghostRisk = typeof job.ghostRisk === "number" ? job.ghostRisk : 0;
        if (ghostRisk > 0) {
          score *= 1 - 0.5 * ghostRisk;
        }

        return {
          ...job,
          relevanceScore: score,
          skillsMatchedCount,
          isWatchMatch: watchMatched,
        };
      });

    // Sort feed items by relevance score
    scoredFeed.sort((a, b) => {
      if (b.relevanceScore !== a.relevanceScore) {
        return b.relevanceScore - a.relevanceScore;
      }
      const dateA = new Date(a.postedDate || a.lastSeenAt || 0).getTime();
      const dateB = new Date(b.postedDate || b.lastSeenAt || 0).getTime();
      return dateB - dateA;
    });

    // 5. Paginate results
    const total = scoredFeed.length;
    const startIndex = (page - 1) * limit;
    const paginatedFeed = scoredFeed.slice(startIndex, startIndex + limit);

    return {
      feed: paginatedFeed,
      pagination: {
        total,
        page,
        pages: Math.ceil(total / limit),
        limit,
      },
    };
  }
}
