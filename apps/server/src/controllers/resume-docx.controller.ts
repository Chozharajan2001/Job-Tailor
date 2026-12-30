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

    const nextVersion = (await Resume.countDocuments({ userId })) + 1;
    const versionLabel = `${resume.versionLabel}_docx_v${nextVersion}`;

    let docxUrl: string;
    if (config.cloudinary.cloudName && config.cloudinary.apiKey) {
      docxUrl = await uploadToCloudinary(tailoredBuffer, versionLabel, "docx");
    } else {
      docxUrl = DOCX_DATA_URL_PREFIX + tailoredBuffer.toString("base64");
    }

    const source = resume.toObject();
    const created = await Resume.create({
      userId,
      jobId: resume.jobId,
      version: nextVersion,
      versionLabel,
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
