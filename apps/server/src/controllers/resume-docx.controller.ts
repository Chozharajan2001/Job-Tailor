import { Request, Response } from "express";
import { Resume } from "../models/Resume.model.js";
import { uploadToCloudinary } from "../services/pdf-generator.service.js";
import { config } from "../config/index.js";
import {
  fetchMasterDocx,
  renderTailoredDocx,
} from "../services/docx-tailor.service.js";

export class NoDocxMasterError extends Error {
  constructor() {
    super("No DOCX master resume available for this user.");
    this.name = "NoDocxMasterError";
  }
}

/**
 * Render the tailored DOCX bytes for a resume from the user's DOCX
 * master (#17 path, shared with the Google Docs export in #23).
 * Throws NoDocxMasterError when the user has no DOCX master.
 */
export async function renderTailoredDocxBuffer(
  userId: string,
  resume: {
    isProfileResume?: boolean;
    sourceFormat?: string;
    docxUrl?: string;
    tailoredSummary?: string;
    skills?: unknown;
    experience?: unknown;
    projects?: unknown;
  },
): Promise<Buffer> {
  const master =
    resume.isProfileResume && resume.sourceFormat === "docx" && resume.docxUrl
      ? resume
      : await Resume.findOne({
          userId,
          isProfileResume: true,
          sourceFormat: "docx",
          docxUrl: { $exists: true, $ne: null },
        })
          .sort({ createdAt: -1 })
          .exec();
  if (!master?.docxUrl) throw new NoDocxMasterError();
  const masterBuffer = await fetchMasterDocx(master.docxUrl);
  return renderTailoredDocx(masterBuffer, {
    summary: resume.tailoredSummary || "",
    skills: (resume.skills ?? []) as never,
    experience: (resume.experience ?? []) as never,
    projects: (resume.projects ?? []) as never,
  });
}

const DOCX_DATA_URL_PREFIX =
  "data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,";

/**
 * POST /api/v1/resumes/:id/docx (#17)
 *
 * Renders a tailored DOCX from the user's immutable DOCX master plus
 * this resume's current structured sections (so #18 review decisions
 * apply), stores it as a NEW job-linked version, and returns its URL.
 * The master file is only read, never modified. With Cloudinary
 * configured the file lands there; otherwise a data URL is returned
 * (mirrors the PDF generation fallback).
 */
export async function downloadDocx(req: Request, res: Response): Promise<void> {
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

    let tailoredBuffer: Buffer;
    try {
      tailoredBuffer = await renderTailoredDocxBuffer(userId, resume);
    } catch (err) {
      if (err instanceof NoDocxMasterError) {
        res.status(400).json({
          success: false,
          error: {
            code: "NO_DOCX_MASTER",
            message:
              "Upload a DOCX master resume first (Resume Tailor upload), then export tailored copies.",
          },
        });
        return;
      }
      throw err;
    }

    let nextVersion = (await Resume.countDocuments({ userId })) + 1;
    const versionLabelFor = (version: number): string =>
      `${resume.versionLabel}_docx_v${version}`;

    let docxUrl: string;
    if (config.cloudinary.cloudName && config.cloudinary.apiKey) {
      docxUrl = await uploadToCloudinary(
        tailoredBuffer,
        versionLabelFor(nextVersion),
        "docx",
      );
    } else {
      docxUrl = DOCX_DATA_URL_PREFIX + tailoredBuffer.toString("base64");
    }

    const source = resume.toObject();
    // AUD-32: count+1 can collide with a parallel version insert on the
    // unique {userId, jobId, version} index (E11000). Retry with a
    // recomputed version (never below the current scope max + 1), bounded
    // at 4 attempts, mirroring the web generate path. The rendered bytes /
    // docxUrl are computed once above and reused across attempts.
    let created: unknown = null;
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      try {
        created = await Resume.create({
          userId,
          jobId: resume.jobId,
          version: nextVersion,
          versionLabel: versionLabelFor(nextVersion),
          templateId: resume.templateId,
          tailoredSummary: source.tailoredSummary ?? "",
          skills: source.skills ?? [],
          experience: source.experience ?? [],
          projects: source.projects ?? [],
          sectionOrder: source.sectionOrder ?? [],
          atsScore: source.atsScore,
          status: "generated",
          sourceFormat: "docx",
          docxUrl,
        });
        break;
      } catch (createErr) {
        if ((createErr as { code?: number })?.code === 11000 && attempt < 4) {
          const fresh = await Resume.findOne(
            resume.jobId ? { userId, jobId: resume.jobId } : { userId },
          )
            .sort({ version: -1 })
            .select("version")
            .lean()
            .exec();
          const count = await Resume.countDocuments({ userId });
          nextVersion = Math.max(count + 1, (fresh?.version ?? 0) + 1);
          continue;
        }
        throw createErr;
      }
    }

    res.json({
      success: true,
      data: { docxUrl, resume: created },
    });
  } catch (error) {
    console.error("DOCX download error:", error);
    res.status(500).json({
      success: false,
      error: {
        code: "DOCX_RENDER_FAILED",
        message: "Failed to generate the tailored DOCX.",
      },
    });
  }
}
