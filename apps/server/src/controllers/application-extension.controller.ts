import { Request, Response } from "express";
import { z } from "zod";
import { Application } from "../models/Application.model.js";
import { findOrCreateJob } from "../services/job-upsert.service.js";
import type { ApplicationDraft } from "../services/application-draft.types.js";
import { awardEventSafe } from "../services/gamification.service.js";

const draftSchema = z.object({
  platform: z.enum([
    "greenhouse",
    "lever",
    "ashby",
    "workday",
    "linkedin",
    "indeed",
    "naukri",
    "generic",
    "unknown",
  ]),
  // Copilot capture (#14 v2): "saved" records only the Job (no
  // Application yet); omitted means "applied" - fully back-compatible
  // with every auto-track payload shipped before this field existed.
  intent: z.enum(["applied", "saved"]).optional().default("applied"),
  sourceUrl: z.string().url(),
  companyName: z.string().min(1).max(200),
  jobTitle: z.string().min(1).max(200),
  jdRawText: z.string().max(200000),
  detectedAt: z.string().datetime(),
});

/**
 * POST /api/v1/applications/from-extension
 *
 * Auth: `x-api-key` (see api-key-auth middleware mounted in app.ts).
 *
 * Body: a draft ApplicationDetected by the browser extension.
 *
 * Behaviour:
 *   1. Upsert the Job (URL first, then company+title within 60 days, then create).
 *   2. Look for an existing Application on (userId, jobId). If found, return
 *      it with `applicationCreated: false` (idempotent).
 *   3. Otherwise create the Application with status='applied' and a timeline
 *      event recording the platform + URL that produced it.
 *
 * Response: `{ success, data: { jobId, applicationId, jobCreated, applicationCreated } }`
 */
export async function createFromExtension(
  req: Request,
  res: Response,
): Promise<void> {
  const parsed = draftSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: {
        code: "INVALID_DRAFT",
        message: parsed.error.issues[0]?.message ?? "Invalid draft payload",
        details: parsed.error.issues,
      },
    });
    return;
  }
  const draftBody = parsed.data as ApplicationDraft;
  const userId = req.user!.userId;

  const { job, created: jobCreated } = await findOrCreateJob(userId, draftBody);

  const existing = await Application.findOne({ userId, jobId: job._id });
  if (existing) {
    res.json({
      success: true,
      data: {
        jobId: job._id,
        applicationId: existing._id,
        jobCreated,
        applicationCreated: false,
      },
    });
    return;
  }

  if (draftBody.intent === "saved") {
    res.status(201).json({
      success: true,
      data: {
        jobId: job._id,
        applicationId: null,
        jobCreated,
        applicationCreated: false,
        intent: "saved",
      },
    });
    return;
  }

  // AUD-32: two parallel reports can both miss the findOne above and race
  // this create. The {userId, jobId} unique index is the arbiter, so an
  // E11000 is mapped back to the idempotent existing-application result
  // (re-reading the winner) instead of a 500 -- and, like the findOne
  // branch, the loser mints no gamification award.
  let application;
  try {
    application = await Application.create({
      userId,
      jobId: job._id,
      status: "applied",
      previousStatus: [],
      timelineEvents: [
        {
          event: "Application recorded via browser extension",
          description: `Detected on ${draftBody.platform} at ${draftBody.sourceUrl}`,
          eventDate: new Date(draftBody.detectedAt),
          type: "status_change",
        },
      ],
      reminders: [],
    });
  } catch (err) {
    if ((err as { code?: number })?.code === 11000) {
      const winner = await Application.findOne({
        userId,
        jobId: job._id,
      }).exec();
      if (winner) {
        res.json({
          success: true,
          data: {
            jobId: job._id,
            applicationId: winner._id,
            jobCreated,
            applicationCreated: false,
          },
        });
        return;
      }
    }
    throw err;
  }

  // Gamification (#22): an extension-tracked submission is a real
  // "applied" event; duplicate extension reports hit the existing-
  // application branch above and never reach this award.
  await awardEventSafe(
    userId,
    "application_applied",
    `application:${application._id}:applied`,
  );

  res.status(201).json({
    success: true,
    data: {
      jobId: job._id,
      applicationId: application._id,
      jobCreated,
      applicationCreated: true,
      intent: "applied",
    },
  });
}
