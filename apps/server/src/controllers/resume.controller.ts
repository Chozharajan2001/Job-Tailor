import { Request, Response } from "express";
import { Resume, IResume } from "../models/Resume.model.js";
import { Job, IJob } from "../models/Job.model.js";
import { Profile, IProfile } from "../models/Profile.model.js";
import { tailorResume } from "../services/resume-tailor.service.js";
import { awardEventSafe } from "../services/gamification.service.js";
import {
  scoreATS,
  ATS_ENGINE_VERSION,
} from "../services/ats-scoring.service.js";
import { scoreCache, scoreKey } from "../services/score-cache.js";
import {
  generatePDF,
  uploadToCloudinary,
} from "../services/pdf-generator.service.js";
import { config } from "../config/index.js";
import { parseResumeText } from "../services/resume-parser.service.js";
import { upsertProfileFromParsed } from "../services/profile.service.js";
import {
  extractDocxText,
  hasZipMagic,
  readDocxDocumentXml,
} from "../services/docx-tailor.service.js";
import multer from "multer";
import path from "path";
import fs from "fs";

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const uploadDir = "uploads/resumes";
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (_req, file, cb) => {
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `resume-${uniqueSuffix}${path.extname(file.originalname)}`);
  },
});

const fileFilter = (
  _req: Request,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback,
) => {
  if (file.mimetype === "application/pdf") {
    cb(null, true);
  } else {
    cb(new Error("Only PDF files are allowed"));
  }
};

export const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
});

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const docxFileFilter = (
  _req: Request,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback,
) => {
  const isDocxName = file.originalname.toLowerCase().endsWith(".docx");
  const isDocxMime =
    file.mimetype === DOCX_MIME || file.mimetype === "application/octet-stream";
  if (isDocxName && isDocxMime) {
    cb(null, true);
  } else {
    cb(new Error("Only DOCX files are allowed"));
  }
};

export const docxUpload = multer({
  storage,
  fileFilter: docxFileFilter,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
});

/** AUD-12: content sniff - a PDF must actually start with the %PDF- header. */
function hasPdfMagic(buffer: Buffer): boolean {
  return buffer.length >= 5 && buffer.toString("latin1", 0, 5) === "%PDF-";
}

/**
 * POST /api/v1/resumes/generate — Generate tailored resume for a job.
 */
export async function generateResume(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.userId;
  const { jobId, options = {}, templateId } = req.body;

  // Validate inputs
  if (!jobId) {
    res.status(400).json({
      success: false,
      error: {
        code: "MISSING_JOB_ID",
        message: "jobId is required to generate a resume.",
      },
    });
    return;
  }

  // Fetch job
  const job = await Job.findOne({ _id: jobId, userId }).lean<IJob>().exec();
  if (!job) {
    res.status(404).json({
      success: false,
      error: { code: "JOB_NOT_FOUND", message: "Job not found." },
    });
    return;
  }

  if (!job.parsedJD) {
    res.status(400).json({
      success: false,
      error: {
        code: "JD_NOT_PARSED",
        message:
          "Job JD has not been parsed yet. Call POST /jobs/:id/parse first.",
      },
    });
    return;
  }

  // Fetch master profile
  const profile = await Profile.findOne({ userId }).lean().exec();
  if (!profile) {
    res.status(404).json({
      success: false,
      error: {
        code: "PROFILE_NOT_FOUND",
        message: "Master profile not found. Create your profile first.",
      },
    });
    return;
  }

  // Get next version number for this job from the current max (not the
  // count, so deleted versions are never reused). The tailor engine runs
  // once; only the insert retries — a parallel generate that wins the race
  // takes our version via the unique {userId,jobId,version} index (E11000),
  // so we re-read the max and try the next number (max 4 attempts).
  const latest = await Resume.findOne({ userId, jobId })
    .sort({ version: -1 })
    .select("version")
    .lean()
    .exec();
  let nextVersion = (latest?.version ?? 0) + 1;

  try {
    // Run the tailor engine!
    const tailored = await tailorResume(
      profile as unknown as IProfile,
      job.parsedJD,
      options,
    );

    let resume: unknown = null;
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const versionLabel = `${job.companyName}_${job.jobTitle.replace(/\s+/g, "_")}_v${nextVersion}`;
      try {
        // Save generated resume
        resume = await Resume.create({
          userId,
          jobId: job._id,
          version: nextVersion,
          versionLabel,
          templateId: templateId ?? "classic",
          tailoredSummary: tailored.tailoredSummary,
          skills: tailored.skills,
          experience: tailored.experience,
          projects: tailored.projects || [],
          sectionOrder: tailored.sectionOrder,
          atsScore: tailored.atsScore,
          status: "generated",
        });
        break;
      } catch (createErr) {
        if ((createErr as { code?: number })?.code === 11000 && attempt < 4) {
          const fresh = await Resume.findOne({ userId, jobId })
            .sort({ version: -1 })
            .select("version")
            .lean()
            .exec();
          nextVersion = (fresh?.version ?? nextVersion) + 1;
          continue;
        }
        throw createErr;
      }
    }

    // Gamification (#22): a job-linked tailoring is a real event; minted
    // here (not on DOCX/PDF render) so re-exports never re-award. The
    // award observes generation - its failure never fails the request.
    const generatedId = (resume as { _id?: unknown } | null)?._id;
    if (generatedId) {
      await awardEventSafe(
        userId,
        "resume_tailored",
        `resume:${generatedId}:tailored`,
      );
    }

    res.status(201).json({ success: true, data: { resume } });
  } catch (error) {
    console.error("Resume generation failed:", error);
    res.status(500).json({
      success: false,
      error: {
        code: "RESUME_GENERATION_FAILED",
        message: "Resume generation failed. Try again.",
      },
    });
  }
}

/**
 * GET /api/v1/resumes — List resumes (filterable by jobId).
 */
export async function listResumes(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;
  // Express 5 query values can be string | ParsedQs | arrays;
  // Mongoose 9 filter types reject non-strings (coerce to undefined).
  const jobId =
    typeof req.query.jobId === "string" ? req.query.jobId : undefined;

  const query: Record<string, unknown> = { userId };
  if (jobId) query.jobId = jobId;

  const resumes = await Resume.find(query)
    .sort({ createdAt: -1 })
    .lean<IResume[]>()
    .exec();

  res.json({ success: true, data: { resumes } });
}

/**
 * GET /api/v1/resumes/:id — Get single resume with full detail.
 */
export async function getResume(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const resume = await Resume.findOne({ _id: req.params.id, userId })
    .lean<IResume>()
    .exec();

  if (!resume) {
    res.status(404).json({
      success: false,
      error: { code: "RESUME_NOT_FOUND", message: "Resume not found." },
    });
    return;
  }

  res.json({ success: true, data: { resume } });
}

/**
 * PUT /api/v1/resumes/:id — Manually edit generated resume content.
 */
export async function updateResume(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;

  const resume = await Resume.findOneAndUpdate(
    { _id: req.params.id, userId },
    req.body,
    { returnDocument: "after" },
  )
    .lean<IResume>()
    .exec();

  if (!resume) {
    res.status(404).json({
      success: false,
      error: { code: "RESUME_NOT_FOUND", message: "Resume not found." },
    });
    return;
  }

  res.json({ success: true, data: { resume } });
}

/**
 * POST /api/v1/resumes/:id/pdf — Generate and download PDF for a resume.
 */
export async function downloadPDF(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;

  const resume = await Resume.findOne({ _id: req.params.id, userId }).exec();

  if (!resume) {
    res.status(404).json({
      success: false,
      error: { code: "RESUME_NOT_FOUND", message: "Resume not found." },
    });
    return;
  }

  try {
    const { pdfUrl } = await generatePDF(resume);

    // Update resume with PDF URL if it's a Cloudinary URL (not base64)
    if (!pdfUrl.startsWith("data:")) {
      resume.pdfUrl = pdfUrl;
      await resume.save();
    }

    res.json({ success: true, data: { pdfUrl, resumeId: resume._id } });
  } catch (error) {
    console.error("PDF generation failed:", error);
    res.status(500).json({
      success: false,
      error: {
        code: "PDF_GENERATION_FAILED",
        message: "PDF generation failed. Try again.",
      },
    });
  }
}

/**
 * POST /api/v1/resumes/upload — Upload existing resume PDF.
 */
export async function uploadResumePDF(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.userId;

  if (!req.file) {
    res.status(400).json({
      success: false,
      error: { code: "NO_FILE_UPLOADED", message: "No PDF file uploaded." },
    });
    return;
  }

  // Ensure Cloudinary is configured
  if (!config.cloudinary.cloudName || !config.cloudinary.apiKey) {
    if (fs.existsSync(req.file.path)) {
      try {
        fs.unlinkSync(req.file.path);
      } catch (e) {
        // ignore
      }
    }
    res.status(500).json({
      success: false,
      error: {
        code: "CLOUDINARY_NOT_CONFIGURED",
        message: "Cloudinary storage is not configured on the server.",
      },
    });
    return;
  }

  try {
    const existingResumes = await Resume.countDocuments({ userId });
    let nextVersion = existingResumes + 1;

    // Clean original name for versionLabel
    const originalNameClean = req.file.originalname
      .replace(/\.[^/.]+$/, "")
      .replace(/[^a-zA-Z0-9_\-\s]/g, "");
    let versionLabel = `${originalNameClean}_v${nextVersion}`;

    // Read the temp file buffer and upload to Cloudinary
    const buffer = fs.readFileSync(req.file.path);

    // AUD-12: the multer fileFilter only sees the client-supplied
    // mimetype; verify the content really is a PDF before storing it.
    if (!hasPdfMagic(buffer)) {
      if (fs.existsSync(req.file.path)) {
        try {
          fs.unlinkSync(req.file.path);
        } catch (e) {
          // ignore
        }
      }
      res.status(400).json({
        success: false,
        error: {
          code: "INVALID_PDF",
          message: "File content does not match a PDF document.",
        },
      });
      return;
    }

    const pdfUrl = await uploadToCloudinary(buffer, versionLabel);

    // Clean up the local temp file saved by multer
    if (fs.existsSync(req.file.path)) {
      try {
        fs.unlinkSync(req.file.path);
      } catch (e) {
        // ignore
      }
    }

    // AUD-32: count+1 version allocation races a parallel upload. Retry
    // the insert on E11000 with a recomputed version (never below the
    // current max + 1), bounded at 4 attempts. The Cloudinary upload above
    // already happened, so only the DB row is retried.
    let resume: unknown = null;
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      try {
        resume = await Resume.create({
          userId,
          version: nextVersion,
          versionLabel,
          pdfUrl,
          status: "draft",
          skills: [],
          experience: [],
          projects: [],
          sectionOrder: ["skills", "experience", "projects", "education"],
          atsScore: {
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
          },
        });
        break;
      } catch (createErr) {
        if ((createErr as { code?: number })?.code === 11000 && attempt < 4) {
          const fresh = await Resume.findOne({ userId })
            .sort({ version: -1 })
            .select("version")
            .lean()
            .exec();
          const count = await Resume.countDocuments({ userId });
          nextVersion = Math.max(
            count + 1,
            (fresh?.version ?? nextVersion) + 1,
          );
          versionLabel = `${originalNameClean}_v${nextVersion}`;
          continue;
        }
        throw createErr;
      }
    }

    res.status(201).json({
      success: true,
      data: {
        resume,
        pdfUrl,
        filename: req.file.filename,
        message: "Resume PDF uploaded to Cloudinary successfully",
      },
    });
  } catch (error) {
    console.error("Failed to create resume entry on upload:", error);

    // Attempt local file cleanup
    if (req.file && fs.existsSync(req.file.path)) {
      try {
        fs.unlinkSync(req.file.path);
      } catch (e) {
        // ignore
      }
    }

    res.status(500).json({
      success: false,
      error: {
        code: "UPLOAD_REGISTRATION_FAILED",
        message: "Failed to upload resume to Cloudinary.",
      },
    });
  }
}

/**
 * GET /api/v1/resumes/:id/reuse — Get latest resume for reuse in new application.
 */
export async function getReusableResume(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.userId;
  const jobId =
    typeof req.query.jobId === "string" ? req.query.jobId : undefined;

  // If jobId provided, get latest resume for that job
  if (jobId) {
    const resume = await Resume.findOne({ userId, jobId })
      .sort({ version: -1 })
      .lean<IResume>()
      .exec();

    if (!resume) {
      res.status(404).json({
        success: false,
        error: {
          code: "NO_RESUME_FOUND",
          message: "No existing resume found for this job.",
        },
      });
      return;
    }

    res.json({ success: true, data: { resume, canReuse: true } });
    return;
  }

  // Otherwise, get most recent resume across all jobs
  const resume = await Resume.findOne({ userId })
    .sort({ createdAt: -1 })
    .lean<IResume>()
    .exec();

  if (!resume) {
    res.status(404).json({
      success: false,
      error: { code: "NO_RESUME_FOUND", message: "No existing resumes found." },
    });
    return;
  }

  res.json({ success: true, data: { resume, canReuse: true } });
}

/**
 * POST /api/v1/resumes/quick-ats-check — Quick ATS score check for a job without generating full resume.
 * Uses job-specific attached resume if available, otherwise uses profile-based resume.
 */
export async function quickATSCheck(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.userId;
  const { jobId } = req.body;

  // Validate inputs
  if (!jobId) {
    res.status(400).json({
      success: false,
      error: { code: "MISSING_JOB_ID", message: "jobId is required." },
    });
    return;
  }

  try {
    // Get the job with parsed JD
    const job = await Job.findOne({ _id: jobId, userId }).lean<IJob>().exec();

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

    // Determine which resume to use for ATS check
    let resumeToUse: IResume | null = null;
    let resumeSource: "attached" | "profile" | "none" = "none";

    // Priority 1: Check if job has an attached resume
    if (job.attachedResumeId) {
      const attachedResume = await Resume.findOne({
        _id: job.attachedResumeId,
        userId,
      })
        .lean<IResume>()
        .exec();

      if (attachedResume) {
        resumeToUse = attachedResume;
        resumeSource = "attached";
      }
    }

    // Priority 2: If no attached resume, use profile-based resume
    if (!resumeToUse) {
      const profileResume = await Resume.findOne({
        userId,
        isProfileResume: true,
      })
        .sort({ createdAt: -1 })
        .lean<IResume>()
        .exec();

      if (profileResume) {
        resumeToUse = profileResume;
        resumeSource = "profile";
      }
    }

    // If no resume found at all
    if (!resumeToUse) {
      res.status(404).json({
        success: false,
        error: {
          code: "NO_RESUME_AVAILABLE",
          message:
            "No resume available for ATS check. Please upload a resume to your profile or attach one to this job.",
          suggestion:
            "Go to Profile page to set up your master resume, or upload a resume when creating/editing this job.",
        },
      });
      return;
    }

    // Calculate ATS score (v2 engine), served from the in-process cache when
    // the same resume content × parsed JD × engine version was scored before.
    // Degraded results are never cached, so a retry after provider recovery
    // re-runs the full pipeline.
    const resumeContent = {
      summary: resumeToUse.tailoredSummary || "",
      skills: resumeToUse.skills as any,
      experience: resumeToUse.experience as any,
      projects: resumeToUse.projects as any,
    };
    const cacheKey = scoreKey(resumeContent, job.parsedJD, ATS_ENGINE_VERSION);
    let atsScore = scoreCache.get(cacheKey);
    if (!atsScore) {
      atsScore = await scoreATS(resumeContent, job.parsedJD);
      scoreCache.set(cacheKey, atsScore);
    }

    res.json({
      success: true,
      data: {
        atsScore,
        resumeSource, // Indicates whether we used 'attached' or 'profile' resume
        resumeId: resumeToUse._id,
        resumeVersionLabel: resumeToUse.versionLabel,
        pdfUrl: resumeToUse.pdfUrl,
        message:
          resumeSource === "attached"
            ? "ATS score calculated using job-specific attached resume"
            : "ATS score calculated using your profile-based master resume",
      },
    });
  } catch (error) {
    console.error("Quick ATS check error:", error);
    res.status(500).json({
      success: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "Failed to perform ATS check. Please try again.",
      },
    });
  }
}

/**
 * POST /api/v1/resumes — Create a profile-based master resume.
 * This is the user's complete professional profile resume (isProfileResume: true).
 */
export async function createProfileResume(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.userId;
  const {
    versionLabel,
    tailoredSummary,
    skills,
    experience,
    projects,
    sectionOrder,
    atsScore,
    templateId,
  } = req.body;

  // Validate required fields
  if (!versionLabel) {
    res.status(400).json({
      success: false,
      error: {
        code: "MISSING_VERSION_LABEL",
        message: "versionLabel is required.",
      },
    });
    return;
  }

  try {
    // Check if user already has a profile resume
    const existingProfileResume = await Resume.findOne({
      userId,
      isProfileResume: true,
    }).exec();
    if (existingProfileResume) {
      res.status(409).json({
        success: false,
        error: {
          code: "PROFILE_RESUME_EXISTS",
          message:
            "Profile resume already exists. Use PUT /resumes/profile to update it.",
          existingResumeId: existingProfileResume._id,
        },
      });
      return;
    }

    // Validate skills array
    const validatedSkills = Array.isArray(skills) ? skills : [];
    const validatedExperience = Array.isArray(experience) ? experience : [];
    const validatedProjects = Array.isArray(projects) ? projects : [];
    const validatedSectionOrder = Array.isArray(sectionOrder)
      ? sectionOrder
      : ["summary", "skills", "experience", "projects", "education"];

    // Default ATS score structure if not provided
    const defaultATSScore = {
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
    };

    // AUD-32: the check above races a parallel create. The partial unique
    // singleton index (Resume.model: one pdf-template profile resume per user)
    // is the arbiter -- on E11000 re-read the winner and return the same
    // 409 PROFILE_RESUME_EXISTS the pre-check produces.
    let resume;
    try {
      resume = await Resume.create({
        userId,
        version: 1,
        versionLabel,
        templateId: templateId ?? "classic",
        tailoredSummary: tailoredSummary || "",
        skills: validatedSkills,
        experience: validatedExperience,
        projects: validatedProjects,
        sectionOrder: validatedSectionOrder,
        atsScore: atsScore || defaultATSScore,
        status: "draft",
        isProfileResume: true,
      });
    } catch (createErr) {
      if ((createErr as { code?: number })?.code === 11000) {
        const winner = await Resume.findOne({
          userId,
          isProfileResume: true,
        })
          .lean()
          .exec();
        if (winner) {
          res.status(409).json({
            success: false,
            error: {
              code: "PROFILE_RESUME_EXISTS",
              message:
                "Profile resume already exists. Use PUT /resumes/profile to update it.",
              existingResumeId: winner._id,
            },
          });
          return;
        }
      }
      throw createErr;
    }

    res.status(201).json({ success: true, data: { resume } });
  } catch (error) {
    console.error("Profile resume creation failed:", error);
    res.status(500).json({
      success: false,
      error: {
        code: "PROFILE_RESUME_CREATION_FAILED",
        message: "Could not create the profile resume. Try again.",
      },
    });
  }
}

/**
 * PUT /api/v1/resumes/profile — Update the user's profile-based master resume.
 */
export async function updateProfileResume(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.userId;

  try {
    const profileResume = await Resume.findOneAndUpdate(
      { userId, isProfileResume: true },
      req.body,
      { returnDocument: "after" },
    )
      .lean<IResume>()
      .exec();

    if (!profileResume) {
      res.status(404).json({
        success: false,
        error: {
          code: "PROFILE_RESUME_NOT_FOUND",
          message: "Profile resume not found. Create one first.",
        },
      });
      return;
    }

    res.json({ success: true, data: { resume: profileResume } });
  } catch (error) {
    console.error("Profile resume update failed:", error);
    res.status(500).json({
      success: false,
      error: {
        code: "PROFILE_RESUME_UPDATE_FAILED",
        message: "Could not update the profile resume. Try again.",
      },
    });
  }
}

/**
 * GET /api/v1/resumes/profile — Get the user's profile-based master resume.
 */
export async function getProfileResume(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.userId;

  const profileResume = await Resume.findOne({ userId, isProfileResume: true })
    .lean<IResume>()
    .exec();

  if (!profileResume) {
    res.status(404).json({
      success: false,
      error: {
        code: "PROFILE_RESUME_NOT_FOUND",
        message: "No profile resume found.",
      },
    });
    return;
  }

  res.json({ success: true, data: { resume: profileResume } });
}

/**
 * POST /api/v1/resumes/upload-docx (#17) - Upload a DOCX master resume.
 * Stores the original file immutably (Cloudinary, like PDF upload),
 * extracts its text into the structured profile via the existing
 * parser path, and records a profile-resume version flagged
 * sourceFormat=docx. Tailoring renders from this master at download
 * time (see resume-docx.controller), never mutating it.
 */
export async function uploadResumeDocx(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.userId;
  const cleanup = () => {
    if (req.file && fs.existsSync(req.file.path)) {
      try {
        fs.unlinkSync(req.file.path);
      } catch {
        // ignore
      }
    }
  };

  if (!req.file) {
    res.status(400).json({
      success: false,
      error: { code: "NO_FILE_UPLOADED", message: "No DOCX file uploaded." },
    });
    return;
  }

  if (!config.cloudinary.cloudName || !config.cloudinary.apiKey) {
    cleanup();
    res.status(500).json({
      success: false,
      error: {
        code: "CLOUDINARY_NOT_CONFIGURED",
        message: "Cloudinary storage is not configured on the server.",
      },
    });
    return;
  }

  try {
    const buffer = fs.readFileSync(req.file.path);

    // AUD-12: name+mimetype are client-supplied; require the ZIP local
    // file header signature before parsing or storing the bytes.
    if (!hasZipMagic(buffer)) {
      cleanup();
      res.status(400).json({
        success: false,
        error: {
          code: "INVALID_DOCX",
          message: "File content does not match a DOCX document.",
        },
      });
      return;
    }

    let xml: string;
    try {
      xml = readDocxDocumentXml(buffer);
    } catch {
      cleanup();
      res.status(400).json({
        success: false,
        error: {
          code: "INVALID_DOCX",
          message: "Could not read this file as a DOCX document.",
        },
      });
      return;
    }

    const text = extractDocxText(xml);
    if (!text.trim()) {
      cleanup();
      res.status(400).json({
        success: false,
        error: {
          code: "DOCX_EMPTY",
          message: "Could not extract text from the DOCX file.",
        },
      });
      return;
    }

    const parsedData = await parseResumeText(text);
    await upsertProfileFromParsed(userId, parsedData);

    const existingResumes = await Resume.countDocuments({ userId });
    let nextVersion = existingResumes + 1;
    const originalNameClean = req.file.originalname
      .replace(/\.[^/.]+$/, "")
      .replace(/[^a-zA-Z0-9_\-\s]/g, "");
    let versionLabel = `${originalNameClean}_v${nextVersion}`;

    const docxUrl = await uploadToCloudinary(buffer, versionLabel, "docx");
    cleanup();

    // AUD-32: retry the insert on E11000 (bounded at 4 attempts) with a
    // recomputed version, mirroring the other upload/generate paths. The
    // Cloudinary upload above already happened, so only the DB row is
    // retried; a persistent collision rethrows into the outer catch.
    let resume: unknown = null;
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      try {
        resume = await Resume.create({
          userId,
          isProfileResume: true,
          version: nextVersion,
          versionLabel,
          docxUrl,
          sourceFormat: "docx",
          status: "draft",
          skills: [],
          experience: [],
          projects: [],
          sectionOrder: ["skills", "experience", "projects", "education"],
          atsScore: {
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
          },
        });
        break;
      } catch (createErr) {
        if ((createErr as { code?: number })?.code === 11000 && attempt < 4) {
          const fresh = await Resume.findOne({ userId })
            .sort({ version: -1 })
            .select("version")
            .lean()
            .exec();
          const count = await Resume.countDocuments({ userId });
          nextVersion = Math.max(
            count + 1,
            (fresh?.version ?? nextVersion) + 1,
          );
          versionLabel = `${originalNameClean}_v${nextVersion}`;
          continue;
        }
        throw createErr;
      }
    }

    res.status(201).json({
      success: true,
      data: {
        resume,
        docxUrl,
        filename: req.file.filename,
        message: "Resume DOCX uploaded successfully",
      },
    });
  } catch (error) {
    console.error("Failed to upload DOCX resume:", error);
    cleanup();
    res.status(500).json({
      success: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "Failed to upload DOCX resume.",
      },
    });
  }
}
