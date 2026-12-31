import { Request, Response } from "express";
import { Application, IApplication } from "../models/Application.model.js";
import { Job } from "../models/Job.model.js";
import { Resume } from "../models/Resume.model.js";
import { Profile } from "../models/Profile.model.js";
import { User } from "../models/User.model.js";
import { generateCoverLetter as generateCoverLetterText } from "../services/cover-letter.service.js";
import { generateCoverLetterPDF } from "../services/pdf-generator.service.js";
import { awardEventSafe } from "../services/gamification.service.js";

/**
 * POST /api/v1/applications — Create a new job application (link job + resume).
 */
export async function createApplication(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.userId;
  const {
    jobId,
    resumeId,
    status = "applied",
    appliedDate = new Date(),
  } = req.body;

  // Validate required fields
  if (!jobId) {
    res.status(400).json({
      success: false,
      error: {
        code: "MISSING_JOB_ID",
        message: "jobId is required to create an application.",
      },
    });
    return;
  }

  // Verify job exists and belongs to user
  const job = await Job.findOne({ _id: jobId, userId }).lean().exec();
  if (!job) {
    res.status(404).json({
      success: false,
      error: {
        code: "JOB_NOT_FOUND",
        message: "Job not found or does not belong to you.",
      },
    });
    return;
  }

  // If resumeId provided, verify it exists
  if (resumeId) {
    const resume = await Resume.findOne({ _id: resumeId, userId })
      .lean()
      .exec();
    if (!resume) {
      res.status(404).json({
        success: false,
        error: {
          code: "RESUME_NOT_FOUND",
          message: "Resume not found or does not belong to you.",
        },
      });
      return;
    }
  }

  // Check if application already exists for this job
  const existingApplication = await Application.findOne({ userId, jobId })
    .lean()
    .exec();
  if (existingApplication) {
    res.status(409).json({
      success: false,
      error: {
        code: "APPLICATION_EXISTS",
        message: "An application for this job already exists.",
        data: { applicationId: existingApplication._id },
      },
    });
    return;
  }

  // Create application with initial timeline event. The pre-check above can
  // race a parallel create (double-click / retry) — the {userId,jobId} unique
  // index is the arbiter, so an E11000 is mapped back to APPLICATION_EXISTS
  // with the winner's id instead of surfacing a generic 409/500.
  let application;
  try {
    application = await Application.create({
      userId,
      jobId,
      resumeId: resumeId || null,
      status,
      previousStatus: [],
      timelineEvents: [
        {
          event: "Application created",
          description: `Application submitted for ${job.jobTitle} at ${job.companyName}`,
          eventDate: new Date(appliedDate),
          type: "status_change",
        },
      ],
      reminders: [],
      callbackReceived: false,
    });
  } catch (err) {
    const code = (err as { code?: number })?.code;
    if (code === 11000) {
      const winner = await Application.findOne({ userId, jobId }).lean().exec();
      res.status(409).json({
        success: false,
        error: {
          code: "APPLICATION_EXISTS",
          message: "An application for this job already exists.",
          data: { applicationId: winner?._id },
        },
      });
      return;
    }
    throw err;
  }

  // Update job status to match application
  await Job.findByIdAndUpdate(jobId, { status, appliedDate });

  // Gamification (#22): observe the creation - never breaks it. Saved/
  // rejected/withdrawn creations mint nothing; entering the applied
  // pipeline or an outcome stage awards once per application.
  if (status === "applied" || status === "screening") {
    await awardEventSafe(
      userId,
      "application_applied",
      `application:${application._id}:applied`,
    );
  } else if (status === "interview") {
    await awardEventSafe(
      userId,
      "outcome_interview",
      `application:${application._id}:outcome:interview`,
    );
  } else if (status === "offer") {
    await awardEventSafe(
      userId,
      "outcome_offer",
      `application:${application._id}:outcome:offer`,
    );
  }

  // Populate response
  const populatedApplication = await Application.findById(application._id)
    .populate("jobId", "companyName jobTitle location workType")
    .populate("resumeId", "versionLabel atsScore pdfUrl")
    .lean()
    .exec();

  res
    .status(201)
    .json({ success: true, data: { application: populatedApplication } });
}

/**
 * GET /api/v1/applications — List all applications (for Kanban board data).
 */
// AUD-38: bounded list window. The tracker kanban renders every
// application, so the default stays high enough to preserve today's
// results for realistic histories (500 most recently updated), with
// explicit limit/skip honoured up to a hard cap of 1000. Response
// shape is unchanged.
const APPLICATIONS_DEFAULT_LIMIT = 500;
const APPLICATIONS_MAX_LIMIT = 1000;

function parseListLimit(raw: unknown): number {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0
    ? Math.min(n, APPLICATIONS_MAX_LIMIT)
    : APPLICATIONS_DEFAULT_LIMIT;
}

function parseListSkip(raw: unknown): number {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

export async function listApplications(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.userId;
  const status = req.query.status as string;
  const limit = parseListLimit(
    (req.query as Record<string, unknown> | undefined)?.limit,
  );
  const skip = parseListSkip(
    (req.query as Record<string, unknown> | undefined)?.skip,
  );

  const query: Record<string, unknown> = { userId };
  if (status) query.status = status;

  // Populate job and resume references for rich card display
  const applications = await Application.find(query)
    .populate("jobId", "companyName jobTitle location workType")
    .populate("resumeId", "versionLabel atsScore")
    .sort({ updatedAt: -1 })
    .skip(skip)
    .limit(limit)
    .lean<IApplication[]>()
    .exec();

  res.json({ success: true, data: { applications } });
}

/**
 * GET /api/v1/applications/:id — Get application detail with full timeline.
 */
export async function getApplication(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.userId;

  const application = await Application.findOne({ _id: req.params.id, userId })
    .populate("jobId")
    .populate("resumeId")
    .lean<IApplication>()
    .exec();

  if (!application) {
    res.status(404).json({
      success: false,
      error: {
        code: "APPLICATION_NOT_FOUND",
        message: "Application not found.",
      },
    });
    return;
  }

  res.json({ success: true, data: { application } });
}

/**
 * PATCH /api/v1/applications/:id/status — Move through pipeline stages.
 */
export async function updateStatus(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const { status, note } = req.body;

  if (!status) {
    res.status(400).json({
      success: false,
      error: { code: "MISSING_STATUS", message: "Status is required." },
    });
    return;
  }

  const validStatuses = [
    "saved",
    "applied",
    "screening",
    "interview",
    "offer",
    "rejected",
    "withdrawn",
  ];
  if (!validStatuses.includes(status)) {
    res.status(400).json({
      success: false,
      error: {
        code: "INVALID_STATUS",
        message: `Invalid status. Must be one of: ${validStatuses.join(", ")}`,
      },
    });
    return;
  }

  // Add timeline event
  const timelineEvent = {
    event: `Status changed to ${status}`,
    description: note || `Application moved to ${status}`,
    eventDate: new Date(),
    type: "status_change",
  };

  const existingApplication = await Application.findOne({
    _id: req.params.id,
    userId,
  })
    .select("status")
    .exec();

  if (!existingApplication) {
    res.status(404).json({
      success: false,
      error: {
        code: "APPLICATION_NOT_FOUND",
        message: "Application not found.",
      },
    });
    return;
  }

  const application = await Application.findOneAndUpdate(
    { _id: req.params.id, userId },
    {
      status,
      $push: {
        timelineEvents: timelineEvent,
        previousStatus: existingApplication.status,
      },
    },
    { returnDocument: "after" },
  )
    .lean()
    .exec();

  if (!application) {
    res.status(404).json({
      success: false,
      error: {
        code: "APPLICATION_NOT_FOUND",
        message: "Application not found.",
      },
    });
    return;
  }

  // Gamification (#22): award on ENTERING applied/interview/offer - moving
  // away and back never re-awards (unique ledger eventKey per transition).
  if (status === "applied" && existingApplication.status !== "applied") {
    await awardEventSafe(
      userId,
      "application_applied",
      `application:${application._id}:applied`,
    );
  } else if (
    status === "interview" &&
    existingApplication.status !== "interview"
  ) {
    await awardEventSafe(
      userId,
      "outcome_interview",
      `application:${application._id}:outcome:interview`,
    );
  } else if (status === "offer" && existingApplication.status !== "offer") {
    await awardEventSafe(
      userId,
      "outcome_offer",
      `application:${application._id}:outcome:offer`,
    );
  }

  res.json({ success: true, data: { application } });
}

/**
 * POST /api/v1/applications/:id/notes — Add a note.
 */
export async function addNote(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const { content } = req.body;

  if (!content?.trim()) {
    res.status(400).json({
      success: false,
      error: { code: "MISSING_CONTENT", message: "Note content is required." },
    });
    return;
  }

  const application = await Application.findOneAndUpdate(
    { _id: req.params.id, userId },
    {
      $push: {
        timelineEvents: {
          event: "Note added",
          description: content.trim(),
          eventDate: new Date(),
          type: "note",
        },
      },
    },
    { returnDocument: "after" },
  )
    .lean()
    .exec();

  if (!application) {
    res.status(404).json({
      success: false,
      error: {
        code: "APPLICATION_NOT_FOUND",
        message: "Application not found.",
      },
    });
    return;
  }

  res.json({ success: true, data: { application } });
}

/**
 * POST /api/v1/applications/:id/reminders — Set a follow-up reminder.
 */
export async function addReminder(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const { message, dueDate } = req.body;

  if (!message?.trim() || !dueDate) {
    res.status(400).json({
      success: false,
      error: {
        code: "MISSING_FIELDS",
        message: "Message and dueDate are required for reminders.",
      },
    });
    return;
  }

  const application = await Application.findOneAndUpdate(
    { _id: req.params.id, userId },
    {
      $push: {
        reminders: {
          message: message.trim(),
          dueDate: new Date(dueDate),
          isCompleted: false,
        },
        timelineEvents: {
          event: "Reminder set",
          description: `${message.trim()} — Due: ${new Date(dueDate).toLocaleDateString()}`,
          eventDate: new Date(),
          type: "reminder" as const,
        },
      },
    },
    { returnDocument: "after" },
  )
    .lean()
    .exec();

  if (!application) {
    res.status(404).json({
      success: false,
      error: {
        code: "APPLICATION_NOT_FOUND",
        message: "Application not found.",
      },
    });
    return;
  }

  res.status(201).json({
    success: true,
    data: {
      reminder: application.reminders[application.reminders.length - 1],
    },
  });
}

/**
 * DELETE /api/v1/applications/:id — Delete a job application.
 */
export async function deleteApplication(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.userId;
  const { id } = req.params;

  const application = await Application.findOne({ _id: id, userId }).exec();
  if (!application) {
    res.status(404).json({
      success: false,
      error: {
        code: "APPLICATION_NOT_FOUND",
        message: "Application not found or does not belong to you.",
      },
    });
    return;
  }

  await Application.deleteOne({ _id: id, userId }).exec();

  // Rollback the legacy Job.status mirror (createApplication syncs it):
  // if the job still mirrors the deleted application's status, revert it
  // to the pipeline default instead of leaving it stuck at e.g. "applied".
  await Job.findOneAndUpdate(
    { _id: application.jobId, userId, status: application.status },
    { $set: { status: "saved" }, $unset: { appliedDate: "" } },
  ).exec();

  res.json({
    success: true,
    data: { message: "Application deleted successfully." },
  });
}

/**
 * PATCH /api/v1/applications/:id/outcome — Record outcome fields.
 * Accepts any combination of: callbackReceived (bool), rejectedReason (string), offerAmount (string).
 */
export async function recordOutcome(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.userId;
  const { callbackReceived, rejectedReason, offerAmount } = req.body;

  const existing = await Application.findOne({ _id: req.params.id, userId })
    .select("callbackReceived")
    .exec();

  if (!existing) {
    res.status(404).json({
      success: false,
      error: {
        code: "APPLICATION_NOT_FOUND",
        message: "Application not found.",
      },
    });
    return;
  }

  const updateFields: Record<string, unknown> = {};
  const newEvents: Array<{
    event: string;
    description: string;
    eventDate: Date;
    type: string;
  }> = [];

  if (typeof callbackReceived === "boolean") {
    updateFields.callbackReceived = callbackReceived;
    if (callbackReceived && !existing.callbackReceived) {
      newEvents.push({
        event: "Callback received",
        description: "Recruiter or employer made contact.",
        eventDate: new Date(),
        type: "status_change",
      });
    }
  }

  if (typeof rejectedReason === "string" && rejectedReason.trim()) {
    updateFields.rejectedReason = rejectedReason.trim();
    newEvents.push({
      event: "Rejection reason recorded",
      description: rejectedReason.trim(),
      eventDate: new Date(),
      type: "note",
    });
  }

  if (typeof offerAmount === "string" && offerAmount.trim()) {
    updateFields.offerAmount = offerAmount.trim();
    newEvents.push({
      event: "Offer details recorded",
      description: offerAmount.trim(),
      eventDate: new Date(),
      type: "note",
    });
  }

  if (Object.keys(updateFields).length === 0) {
    res.status(400).json({
      success: false,
      error: {
        code: "NO_UPDATE_FIELDS",
        message:
          "Provide at least one of: callbackReceived, rejectedReason, offerAmount.",
      },
    });
    return;
  }

  const application = await Application.findOneAndUpdate(
    { _id: req.params.id, userId },
    {
      $set: updateFields,
      ...(newEvents.length > 0
        ? { $push: { timelineEvents: { $each: newEvents } } }
        : {}),
    },
    { returnDocument: "after" },
  )
    .lean()
    .exec();

  res.json({ success: true, data: { application } });
}

/**
 * PATCH /api/v1/applications/:id/reminders/:rid/complete — Mark a reminder done.
 * Keeps the reminder visible in the list (strikethrough in UI) rather than deleting it.
 */
export async function completeReminder(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.userId;
  const { id, rid } = req.params;

  const application = await Application.findOne({ _id: id, userId }).exec();

  if (!application) {
    res.status(404).json({
      success: false,
      error: {
        code: "APPLICATION_NOT_FOUND",
        message: "Application not found.",
      },
    });
    return;
  }

  const reminder = application.reminders.find((r) => r._id.toString() === rid);
  if (!reminder) {
    res.status(404).json({
      success: false,
      error: { code: "REMINDER_NOT_FOUND", message: "Reminder not found." },
    });
    return;
  }

  if (reminder.isCompleted) {
    res.status(409).json({
      success: false,
      error: {
        code: "ALREADY_COMPLETED",
        message: "Reminder is already marked complete.",
      },
    });
    return;
  }

  reminder.isCompleted = true;
  reminder.completedAt = new Date();

  application.timelineEvents.push({
    event: "Reminder completed",
    description: reminder.message,
    eventDate: new Date(),
    type: "reminder",
  });

  await application.save();

  res.json({ success: true, data: { application: application.toObject() } });
}

/**
 * POST /api/v1/applications/:id/cover-letter - Generate a tailored cover
 * letter from the master profile + the job's parsed JD (#5). Truth-bounded:
 * the service only claims facts present in the profile and falls back to a
 * deterministic profile-based letter when the AI provider fails.
 */
export async function generateCoverLetterForApplication(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.userId;

  const application = await Application.findOne({
    _id: req.params.id,
    userId,
  }).exec();
  if (!application) {
    res.status(404).json({
      success: false,
      error: {
        code: "APPLICATION_NOT_FOUND",
        message: "Application not found.",
      },
    });
    return;
  }

  const job = await Job.findOne({ _id: application.jobId, userId })
    .lean()
    .exec();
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

  const user = await User.findById(userId)
    .select("firstName lastName")
    .lean()
    .exec();
  const candidateName =
    [user?.firstName, user?.lastName].filter(Boolean).join(" ") || undefined;

  const coverLetter = await generateCoverLetterText(
    profile as never,
    job.parsedJD,
    { companyName: job.companyName, jobTitle: job.jobTitle, candidateName },
  );
  application.coverLetter = coverLetter;
  await application.save();

  const populatedApplication = await Application.findById(application._id)
    .populate("jobId", "companyName jobTitle location workType")
    .populate("resumeId", "versionLabel atsScore pdfUrl templateId")
    .lean()
    .exec();

  res
    .status(201)
    .json({ success: true, data: { application: populatedApplication } });
}

/**
 * PUT /api/v1/applications/:id/cover-letter - Save inline edits to the
 * stored cover letter (#5).
 */
export async function updateCoverLetter(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.userId;

  const application = await Application.findOne({
    _id: req.params.id,
    userId,
  }).exec();
  if (!application) {
    res.status(404).json({
      success: false,
      error: {
        code: "APPLICATION_NOT_FOUND",
        message: "Application not found.",
      },
    });
    return;
  }

  application.coverLetter = req.body.coverLetter;
  await application.save();

  res.json({ success: true, data: { application } });
}

/**
 * POST /api/v1/applications/:id/cover-letter/pdf - Export the stored cover
 * letter as PDF through the #4 template engine (linked resume's template,
 * classic by default).
 */
export async function downloadCoverLetterPDF(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.userId;

  const application = await Application.findOne({ _id: req.params.id, userId })
    .lean()
    .exec();
  if (!application) {
    res.status(404).json({
      success: false,
      error: {
        code: "APPLICATION_NOT_FOUND",
        message: "Application not found.",
      },
    });
    return;
  }

  if (!application.coverLetter?.trim()) {
    res.status(400).json({
      success: false,
      error: {
        code: "COVER_LETTER_NOT_FOUND",
        message: "Generate a cover letter first.",
      },
    });
    return;
  }

  try {
    const job = await Job.findOne({ _id: application.jobId, userId })
      .select("companyName jobTitle")
      .lean()
      .exec();
    let templateId: string | undefined;
    if (application.resumeId) {
      const resume = await Resume.findOne({ _id: application.resumeId, userId })
        .select("templateId")
        .lean()
        .exec();
      templateId = resume?.templateId;
    }
    const uploadLabel = `${job?.companyName || "Company"}_Cover_Letter`.replace(
      /\s+/g,
      "_",
    );
    const { pdfUrl } = await generateCoverLetterPDF(
      application.coverLetter,
      templateId,
      { companyName: job?.companyName, jobTitle: job?.jobTitle },
      uploadLabel,
    );
    res.json({
      success: true,
      data: { pdfUrl, applicationId: application._id },
    });
  } catch (error) {
    console.error("Cover letter PDF generation failed:", error);
    res.status(500).json({
      success: false,
      error: {
        code: "PDF_GENERATION_FAILED",
        message: "PDF generation failed. Try again.",
      },
    });
  }
}
