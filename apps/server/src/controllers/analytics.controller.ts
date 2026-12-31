import { Request, Response } from "express";
import mongoose from "mongoose";
import { Application, IApplication } from "../models/Application.model.js";
import { Resume, IResume } from "../models/Resume.model.js";
import { Job, IJob } from "../models/Job.model.js";
import { AnalyticsService } from "../services/analytics.service.js";
import { SourceRegistry } from "../models/SourceRegistry.model.js";

/**
 * GET /api/v1/analytics/overview
 * Dashboard stats: totals, rates, pipeline funnel, top skills.
 * All application metrics come from ONE $facet aggregation (was ~12 queries).
 */
export async function getOverview(_req: Request, res: Response): Promise<void> {
  const userId = _req.user!.userId;
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const [aggregation, recentResumes] = await Promise.all([
    Application.aggregate([
      { $match: { userId: new mongoose.Types.ObjectId(userId) } },
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                total: { $sum: 1 },
                thisWeekApplied: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $eq: ["$status", "applied"] },
                          { $gte: ["$createdAt", weekAgo] },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                interviewOrOffer: {
                  $sum: {
                    $cond: [{ $in: ["$status", ["interview", "offer"]] }, 1, 0],
                  },
                },
                offer: {
                  $sum: { $cond: [{ $eq: ["$status", "offer"] }, 1, 0] },
                },
              },
            },
          ],
          funnel: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
          resumePerformance: [
            { $match: { resumeId: { $ne: null } } },
            {
              $lookup: {
                from: "resumes",
                localField: "resumeId",
                foreignField: "_id",
                as: "resume",
                pipeline: [{ $project: { versionLabel: 1 } }],
              },
            },
            { $unwind: { path: "$resume", preserveNullAndEmptyArrays: true } },
            {
              $group: {
                _id: { $ifNull: ["$resume.versionLabel", "unknown"] },
                usageCount: { $sum: 1 },
                successCount: {
                  $sum: {
                    $cond: [{ $in: ["$status", ["interview", "offer"]] }, 1, 0],
                  },
                },
              },
            },
          ],
        },
      },
    ]),
    Resume.find({ userId })
      .sort({ createdAt: -1 })
      .limit(50)
      .populate("jobId")
      .lean(),
  ]);

  const facet = aggregation[0];
  const totals = facet?.totals?.[0] || {
    total: 0,
    thisWeekApplied: 0,
    interviewOrOffer: 0,
    offer: 0,
  };
  const total = totals.total || 0;

  // interviewRate = applications that reached interview or offer / total
  const interviewRate =
    total > 0 ? Math.round((totals.interviewOrOffer / total) * 100) / 100 : 0;
  const offerRate =
    total > 0 ? Math.round((totals.offer / total) * 100) / 100 : 0;

  // Pipeline funnel from the grouped counts
  const pipelineFunnel: Record<string, number> = {
    saved: 0,
    applied: 0,
    screening: 0,
    interview: 0,
    offer: 0,
    rejected: 0,
  };
  for (const bucket of facet?.funnel || []) {
    if (bucket._id && bucket._id in pipelineFunnel) {
      pipelineFunnel[bucket._id] = bucket.count;
    }
  }

  const resumePerformance = (facet?.resumePerformance || []).map(
    (entry: { _id: string; usageCount: number; successCount: number }) => ({
      versionLabel: entry._id,
      usageCount: entry.usageCount,
      callbackRate:
        entry.usageCount > 0
          ? Math.round((entry.successCount / entry.usageCount) * 100) / 100
          : 0,
    }),
  );

  // Calculate average ATS score from recent resumes
  const avgATSScore =
    recentResumes.length > 0
      ? Math.round(
          recentResumes.reduce(
            (sum, r) =>
              sum + ((r as unknown as IResume).atsScore?.overallScore || 0),
            0,
          ) / recentResumes.length,
        )
      : 0;

  // Extract top matching skills from ATS breakdowns of recent resumes
  const skillFrequency: Record<string, number> = {};
  recentResumes.forEach((r) => {
    const resume = r as unknown as IResume;
    if (resume.atsScore?.breakdown?.matchedSkills) {
      resume.atsScore.breakdown.matchedSkills.forEach((ms) => {
        if (ms.presentInResume && ms.presentInJD) {
          skillFrequency[ms.skill] = (skillFrequency[ms.skill] || 0) + 1;
        }
      });
    }
  });
  const topMatchingSkills = Object.entries(skillFrequency)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([skill, count]) => ({ skill, count }));

  // Common missing skills across JDs
  const gapFrequency: Record<string, number> = {};
  recentResumes.forEach((r) => {
    const resume = r as unknown as IResume;
    if (resume.atsScore?.breakdown?.missingSkills) {
      resume.atsScore.breakdown.missingSkills.forEach((ms) => {
        gapFrequency[ms.skill] = (gapFrequency[ms.skill] || 0) + 1;
      });
    }
  });
  const commonGaps = Object.entries(gapFrequency)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([skill, count]) => ({ skill, count }));

  res.json({
    success: true,
    data: {
      totalApplications: total,
      thisWeekApplied: totals.thisWeekApplied,
      interviewRate,
      offerRate,
      averageATSScore: avgATSScore,
      topMatchingSkills,
      commonGaps,
      pipelineFunnel,
      resumePerformance,
    },
  });
}

/**
 * GET /api/v1/analytics/resume-performance
 */
export async function getResumePerformance(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.userId;
  // AUD-38: bounded list window (default 500, cap 1000, optional
  // limit/skip). Response shape unchanged; newest first replaces the
  // previously unspecified order and matches the {userId, createdAt}
  // index (and the overview endpoint's recent-resumes ordering).
  const rawLimit = Number(
    (req.query as Record<string, unknown> | undefined)?.limit,
  );
  const limit =
    Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 1000) : 500;
  const rawSkip = Number(
    (req.query as Record<string, unknown> | undefined)?.skip,
  );
  const skip = Number.isInteger(rawSkip) && rawSkip > 0 ? rawSkip : 0;
  const resumes = await Resume.find({ userId })
    .populate("jobId", "companyName jobTitle status")
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit)
    .lean()
    .exec();

  res.json({ success: true, data: { resumes } });
}

/**
 * GET /api/v1/analytics/status-breakdown
 * Pipeline funnel with counts per stage — single $group aggregation.
 */
export async function getStatusBreakdown(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.userId;

  const stages = [
    "saved",
    "applied",
    "screening",
    "interview",
    "offer",
    "rejected",
    "withdrawn",
  ] as const;

  const grouped = await Application.aggregate([
    { $match: { userId: new mongoose.Types.ObjectId(userId) } },
    { $group: { _id: "$status", count: { $sum: 1 } } },
  ]);

  const countByStatus = new Map<string, number>(
    grouped.map((g) => [g._id as string, g.count as number]),
  );
  const counts = stages.map((stage) => ({
    stage,
    count: countByStatus.get(stage) || 0,
  }));

  res.json({ success: true, data: { stages: counts } });
}

/**
 * GET /api/v1/analytics/skill-gap-report
 * Aggregate skill gaps across all parsed jobs.
 */
export async function getSkillGapReport(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.userId;

  // AUD-53: the two reads are independent - fetch them in parallel
  // instead of jobs-then-resumes sequentially.
  const [jobsWithParsedJD, resumesWithScores] = await Promise.all([
    Job.find({
      userId,
      parsedJD: { $ne: null },
    })
      .select("parsedJD companyName jobTitle")
      .lean<IJob[]>()
      .exec(),
    Resume.find({
      userId,
      "atsScore.overallScore": { $gt: 0 },
    })
      .select("atsScore versionLabel jobId")
      .lean<IResume[]>()
      .exec(),
  ]);
  // AUD-53: keyed lookup replaces the O(jobs) .find() inside the
  // per-skill loop below (was O(resumes x skills x jobs)).
  const parsedJobById = new Map(
    jobsWithParsedJD.map((j) => [j._id.toString(), j] as const),
  );

  // Aggregate required skills from all JDs
  const allRequiredSkills: Record<
    string,
    { count: number; companies: string[] }
  > = {};
  jobsWithParsedJD.forEach((job) => {
    if (!job.parsedJD) return;
    job.parsedJD.requiredSkills.forEach((skill) => {
      if (!allRequiredSkills[skill]) {
        allRequiredSkills[skill] = { count: 0, companies: [] };
      }
      allRequiredSkills[skill].count++;
      allRequiredSkills[skill].companies.push(job.companyName);
    });
  });

  // Find gaps from resume scores
  const aggregateMissing: Record<
    string,
    { frequency: number; suggestions: Set<string>; requiredBy: string[] }
  > = {};
  resumesWithScores.forEach((resume) => {
    if (!resume.atsScore?.breakdown?.missingSkills) return;
    resume.atsScore.breakdown.missingSkills.forEach((ms) => {
      if (!aggregateMissing[ms.skill]) {
        aggregateMissing[ms.skill] = {
          frequency: 0,
          suggestions: new Set(),
          requiredBy: [],
        };
      }
      aggregateMissing[ms.skill].frequency++;
      aggregateMissing[ms.skill].suggestions.add(ms.suggestion);
      if (ms.required && resume.jobId) {
        const job = parsedJobById.get(resume.jobId!.toString());
        if (job) aggregateMissing[ms.skill].requiredBy.push(job.companyName);
      }
    });
  });

  const skillGapReport = Object.entries(aggregateMissing)
    .map(([skill, data]) => ({
      skill,
      frequency: data.frequency,
      suggestions: Array.from(data.suggestions),
      requiredBy: [...new Set(data.requiredBy)],
      jdDemandCount: allRequiredSkills[skill]?.count || 0,
    }))
    .sort((a, b) => b.frequency - a.frequency);

  res.json({
    success: true,
    data: {
      totalJobsAnalyzed: jobsWithParsedJD.length,
      totalResumesScored: resumesWithScores.length,
      skillGapReport,
      mostDemandedSkills: Object.entries(allRequiredSkills)
        .sort((a, b) => b[1].count - a[1].count)
        .slice(0, 10)
        .map(([skill, data]) => ({
          skill,
          demand: data.count,
          companies: data.companies,
        })),
    },
  });
}

const TIME_SERIES_WEEKS = 12;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** UTC Monday of the week containing `d` (bucket anchor for trends). */
function weekStartUtc(d: Date): Date {
  const x = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  );
  const shift = (x.getUTCDay() + 6) % 7; // Monday = 0
  x.setUTCDate(x.getUTCDate() - shift);
  return x;
}

function roundRate(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Per-user application facts joined with linked-resume ATS scores.
 * Shared by the trend/cohort endpoints below: at individual-user scale
 * an in-memory join over lean rows is simpler and more portable than a
 * multi-collection aggregation, and keeps week bucketing testable.
 */
async function loadUserApplicationFacts(userId: string) {
  const [applications, resumes] = await Promise.all([
    Application.find({ userId }).select("createdAt status resumeId").lean(),
    Resume.find({ userId }).select("atsScore").lean(),
  ]);
  const scoreByResumeId = new Map<string, number | null>();
  for (const r of resumes) {
    const s = (r as { atsScore?: { overallScore?: number } }).atsScore
      ?.overallScore;
    scoreByResumeId.set(String(r._id), typeof s === "number" ? s : null);
  }
  const linkedScore = (resumeId: unknown): number | null | undefined => {
    if (!resumeId) return undefined;
    return scoreByResumeId.get(String(resumeId));
  };
  return { applications, linkedScore };
}

function isInterviewStatus(status: string): boolean {
  // Same definition as overview: reached interview or offer (current status).
  return status === "interview" || status === "offer";
}

/**
 * GET /api/v1/analytics/time-series
 * Last 12 UTC weeks (Monday-anchored, zero-filled). Rates use CURRENT
 * status, so a week is "applications created that week, by where they
 * stand now" - retrospective, and labeled as such in the UI.
 */
export async function getTimeSeries(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.userId;
  const { applications, linkedScore } = await loadUserApplicationFacts(userId);

  const currentWeek = weekStartUtc(new Date());
  const firstWeekMs = currentWeek.getTime() - (TIME_SERIES_WEEKS - 1) * WEEK_MS;
  const buckets = Array.from({ length: TIME_SERIES_WEEKS }, (_, i) => ({
    weekStartMs: firstWeekMs + i * WEEK_MS,
    applications: 0,
    interviews: 0,
    atsSum: 0,
    atsCount: 0,
  }));

  for (const app of applications) {
    const idx = Math.round(
      (weekStartUtc(new Date(app.createdAt)).getTime() - firstWeekMs) / WEEK_MS,
    );
    const bucket = buckets[idx];
    if (!bucket) continue; // outside the 12-week window
    bucket.applications += 1;
    if (isInterviewStatus(app.status)) bucket.interviews += 1;
    const score = linkedScore(app.resumeId);
    if (typeof score === "number") {
      bucket.atsSum += score;
      bucket.atsCount += 1;
    }
  }

  const series = buckets.map((b) => ({
    weekStart: new Date(b.weekStartMs).toISOString().slice(0, 10),
    applications: b.applications,
    interviews: b.interviews,
    interviewRate:
      b.applications > 0 ? roundRate(b.interviews / b.applications) : 0,
    avgAtsScore:
      b.atsCount > 0 ? Math.round((b.atsSum / b.atsCount) * 10) / 10 : null,
  }));

  res.json({ success: true, data: { weeks: TIME_SERIES_WEEKS, series } });
}

/**
 * GET /api/v1/analytics/score-cohorts
 * All-time applications grouped by linked-resume ATS band vs outcomes:
 * does a higher score actually convert better for this user? The
 * `no-score` bucket (no linked resume / no stored score) is kept
 * separate so unscored applications never masquerade as band 0-49.
 */
export async function getScoreCohorts(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.userId;
  const { applications, linkedScore } = await loadUserApplicationFacts(userId);

  const bands = [
    { band: "0-49", label: "0-49", test: (s: number) => s < 50 },
    { band: "50-74", label: "50-74", test: (s: number) => s >= 50 && s < 75 },
    { band: "75+", label: "75+", test: (s: number) => s >= 75 },
    {
      band: "no-score",
      label: "No score",
      test: null as null | ((s: number) => boolean),
    },
  ];
  const rows = bands.map((b) => ({
    band: b.band,
    label: b.label,
    count: 0,
    interviews: 0,
    offers: 0,
    interviewRate: 0,
    offerRate: 0,
  }));

  for (const app of applications) {
    const score = linkedScore(app.resumeId);
    const row =
      typeof score === "number"
        ? rows[bands.findIndex((b) => b.test && b.test(score))]
        : rows[3];
    row.count += 1;
    if (isInterviewStatus(app.status)) row.interviews += 1;
    if (app.status === "offer") row.offers += 1;
  }
  for (const row of rows) {
    row.interviewRate =
      row.count > 0 ? roundRate(row.interviews / row.count) : 0;
    row.offerRate = row.count > 0 ? roundRate(row.offers / row.count) : 0;
  }

  res.json({ success: true, data: { cohorts: rows } });
}

/**
 * AUD-37: malformed ids are client errors, not server failures.
 * `logInteraction` now propagates them (BSON/CastError) instead of
 * swallowing; these handlers pre-check the user-supplied id and map
 * propagated id errors to the same 400 INVALID_INPUT used for other
 * bad input here. Every other failure stays the static 500 below.
 */
function isValidCanonicalJobId(value: unknown): boolean {
  return typeof value === "string" && mongoose.Types.ObjectId.isValid(value);
}

function isInvalidIdError(err: unknown): boolean {
  const name = (err as { name?: unknown } | null)?.name;
  return name === "BSONError" || name === "CastError";
}

function invalidCanonicalJobIdBody(): {
  success: false;
  error: { code: string; message: string };
} {
  return {
    success: false,
    error: {
      code: "INVALID_INPUT",
      message: "canonicalJobId must be a valid id",
    },
  };
}

export async function trackSearchClick(
  req: Request,
  res: Response,
): Promise<any> {
  try {
    const { canonicalJobId } = req.body;
    const userId = (req as any).user.userId;

    if (!canonicalJobId) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_INPUT", message: "canonicalJobId is required" },
      });
    }

    if (!isValidCanonicalJobId(canonicalJobId)) {
      return res.status(400).json(invalidCanonicalJobIdBody());
    }

    await AnalyticsService.logInteraction(userId, canonicalJobId, "click");

    return res.status(200).json({
      success: true,
    });
  } catch (err: any) {
    if (isInvalidIdError(err)) {
      return res.status(400).json(invalidCanonicalJobIdBody());
    }
    console.error("❌ trackSearchClick error:", err);
    return res.status(500).json({
      success: false,
      error: { code: "INTERNAL_ERROR", message: "Internal server error." },
    });
  }
}

export async function submitFeedback(
  req: Request,
  res: Response,
): Promise<any> {
  try {
    const { canonicalJobId, interactionType, feedbackComment } = req.body;
    const userId = (req as any).user.userId;

    if (!canonicalJobId || !interactionType) {
      return res.status(400).json({
        success: false,
        error: {
          code: "INVALID_INPUT",
          message: "canonicalJobId and interactionType are required",
        },
      });
    }

    if (
      !["flag_expired", "flag_spam", "still_hiring"].includes(interactionType)
    ) {
      return res.status(400).json({
        success: false,
        error: {
          code: "INVALID_INPUT",
          message:
            "interactionType must be flag_expired, flag_spam or still_hiring",
        },
      });
    }

    if (!isValidCanonicalJobId(canonicalJobId)) {
      return res.status(400).json(invalidCanonicalJobIdBody());
    }

    await AnalyticsService.logInteraction(
      userId,
      canonicalJobId,
      interactionType,
      feedbackComment,
    );

    return res.status(200).json({
      success: true,
    });
  } catch (err: any) {
    if (isInvalidIdError(err)) {
      return res.status(400).json(invalidCanonicalJobIdBody());
    }
    console.error("❌ submitFeedback error:", err);
    return res.status(500).json({
      success: false,
      error: { code: "INTERNAL_ERROR", message: "Internal server error." },
    });
  }
}

export async function getDashboardStats(
  req: Request,
  res: Response,
): Promise<any> {
  try {
    const metrics = await AnalyticsService.getAnalyticsDashboard();
    return res.status(200).json({
      success: true,
      data: metrics,
    });
  } catch (err: any) {
    console.error("❌ getDashboardStats error:", err);
    return res.status(500).json({
      success: false,
      error: { code: "INTERNAL_ERROR", message: "Internal server error." },
    });
  }
}

export async function updateSourceTrustManual(
  req: Request,
  res: Response,
): Promise<any> {
  try {
    const { id } = req.params;
    const { trustScore } = req.body;

    if (
      trustScore === undefined ||
      typeof trustScore !== "number" ||
      trustScore < 0 ||
      trustScore > 1
    ) {
      return res.status(400).json({
        success: false,
        error: {
          code: "INVALID_INPUT",
          message: "trustScore must be a number between 0 and 1",
        },
      });
    }

    const source = await SourceRegistry.findById(id);
    if (!source) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Source not found" },
      });
    }

    source.trustScore = parseFloat(trustScore.toFixed(4));
    await source.save();

    return res.status(200).json({
      success: true,
      data: source,
    });
  } catch (err: any) {
    console.error("❌ updateSourceTrustManual error:", err);
    return res.status(500).json({
      success: false,
      error: { code: "INTERNAL_ERROR", message: "Internal server error." },
    });
  }
}
