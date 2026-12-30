import { Request, Response } from "express";
import { Resume } from "../models/Resume.model.js";
import { generateResumePdfBuffer } from "../services/pdf-generator.service.js";
import {
  checkResumeParsability,
  type ParsabilityResumeInput,
} from "../services/parsability.service.js";

/**
 * POST /api/v1/resumes/:id/parsability-check
 *
 * Generates the resume PDF exactly as a download would (in-memory, no
 * Cloudinary upload), extracts its text back out, and verifies that
 * sections/skills/roles survive - the real-ATS parsability check (#9).
 * Unlike rescore (which never writes), the result IS stored on the
 * resume (atsScore.parsability) so the badge survives reloads. The
 * overall ATS score is untouched.
 */
export async function parsabilityCheck(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const userId = req.user!.userId;
    const resume = await Resume.findOne({ _id: req.params.id, userId });
    if (!resume) {
      res.status(404).json({
        success: false,
        error: {
          code: "RESUME_NOT_FOUND",
          message: "Resume not found or access denied.",
        },
      });
      return;
    }

    const pdfBuffer = await generateResumePdfBuffer(resume);
    const result = await checkResumeParsability(
      pdfBuffer,
      resume as unknown as ParsabilityResumeInput,
    );

    if (!resume.atsScore) {
      resume.set("atsScore", {
        overallScore: 0,
        keywordMatchScore: 0,
        semanticMatchScore: 0,
        sectionCompletenessScore: 0,
        formatScore: 0,
        breakdown: {
          matchedSkills: [],
          missingSkills: [],
          weakSkills: [],
          actionItems: [],
        },
      });
    }
    resume.set("atsScore.parsability", result);
    await resume.save();

    res.json({
      success: true,
      data: {
        resumeId: String(resume._id),
        parsability: result,
      },
    });
  } catch (error) {
    console.error("Parsability check error:", error);
    res.status(500).json({
      success: false,
      error: {
        code: "PARSABILITY_CHECK_FAILED",
        message: "Failed to run the parsability check.",
      },
    });
  }
}
