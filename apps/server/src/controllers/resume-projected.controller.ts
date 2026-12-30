import { Request, Response } from "express";
import { Job } from "../models/Job.model.js";
import { scoreATS } from "../services/ats-scoring.service.js";

/**
 * POST /api/v1/resumes/projected-score (#18)
 *
 * Dry-run ATS scoring over a review preview: the client sends the
 * working-copy sections (master/tailored mix after accept/dismiss
 * toggles) and gets the score the accepted version would receive.
 * Deliberately side-effect free: nothing is persisted and the score
 * cache is neither read nor written (scoreATS itself never caches;
 * only controllers do, and this one does not), so previews cannot
 * pollute later quick-checks. Accepting then persists via the normal
 * PUT /resumes/:id; POST /resumes/:id/rescore remains the confirmation.
 */
export async function projectedScore(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const userId = req.user!.userId;
    const { jobId, tailoredSummary, skills, experience, projects } = req.body;
    const job = await Job.findOne({ _id: jobId, userId });
    if (!job) {
      res.status(404).json({
        success: false,
        error: {
          code: "JOB_NOT_FOUND",
          message: "Job not found or access denied.",
        },
      });
      return;
    }
    if (!job.parsedJD) {
      res.status(400).json({
        success: false,
        error: {
          code: "JD_NOT_PARSED",
          message: "Job description must be parsed first.",
        },
      });
      return;
    }

    const score = await scoreATS(
      {
        summary: tailoredSummary || "",
        skills: skills ?? [],
        experience: experience ?? [],
        projects: projects ?? [],
      } as never,
      job.parsedJD,
    );

    res.json({
      success: true,
      data: { jobId: String(job._id), projected: score },
    });
  } catch (error) {
    console.error("Projected score error:", error);
    res.status(500).json({
      success: false,
      error: {
        code: "PROJECTED_SCORE_FAILED",
        message: "Failed to compute the projected score.",
      },
    });
  }
}
