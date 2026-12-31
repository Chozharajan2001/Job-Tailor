import { Request, Response } from "express";
import { config } from "../config/index.js";
import { Resume } from "../models/Resume.model.js";
import {
  buildAuthUrl,
  disconnectGoogle,
  exchangeCode,
  getAccessToken,
  getAuthedClient,
  getGoogleStatus,
  DRIVE_FILE_SCOPE,
  verifyState,
  GoogleDisconnectedError,
  GoogleNotConfiguredError,
  InvalidGoogleStateError,
} from "../services/google-connection.service.js";
import {
  createDocFromDocx,
  exportFileAsDocx,
  GoogleDriveError,
} from "../services/google-drive.service.js";
import {
  extractDocxText,
  readDocxDocumentXml,
} from "../services/docx-tailor.service.js";
import { parseResumeText } from "../services/resume-parser.service.js";
import { upsertProfileFromParsed } from "../services/profile.service.js";
import {
  NoDocxMasterError,
  renderTailoredDocxBuffer,
} from "./resume-docx.controller.js";
import { uploadToCloudinary } from "../services/pdf-generator.service.js";

/**
 * Google OAuth + Docs import/export (#23, ADR 0005 option B).
 * Connect/callback manage the per-user GoogleConnection; import runs
 * a Picker-granted Doc through the same parse path as DOCX upload;
 * export creates a NEW Google Doc from the #17 tailored DOCX bytes
 * and stores its link on the Resume version. The picked original is
 * only ever read.
 */
const DOCX_DATA_URL_PREFIX =
  "data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,";

function frontendSettingsUrl(query: string): string {
  return `${config.email.frontendUrl.replace(/\/+$/, "")}/settings?${query}`;
}

function sendGoogleError(res: Response, err: unknown): void {
  if (err instanceof GoogleNotConfiguredError) {
    res.status(503).json({
      success: false,
      error: { code: err.code, message: err.message },
    });
    return;
  }
  if (err instanceof GoogleDisconnectedError) {
    res.status(409).json({
      success: false,
      error: { code: err.code, message: err.message },
    });
    return;
  }
  if (err instanceof InvalidGoogleStateError) {
    res.status(400).json({
      success: false,
      error: { code: err.code, message: err.message },
    });
    return;
  }
  if (err instanceof GoogleDriveError) {
    res.status(400).json({
      success: false,
      error: { code: err.code, message: err.message },
    });
    return;
  }
  throw err;
}

/**
 * GET /api/v1/google/connect - returns the Google consent URL as JSON
 * (drive.file only). The client navigates to it: a bare redirect
 * cannot carry the Bearer token this API requires, and putting the
 * access token in a query string would leak it into logs/history.
 */
export async function connectGoogle(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    res.json({
      success: true,
      data: {
        url: buildAuthUrl(
          req.user!.userId,
          req.query.feature === "gmail" ? "gmail" : "drive",
        ),
      },
    });
  } catch (err) {
    sendGoogleError(res, err);
  }
}

/**
 * GET /api/v1/google/callback - unauthenticated by design (Google
 * redirects here); the signed state binds the exchange to the user
 * who started it. Always redirects back to Settings with an outcome.
 */
export async function googleCallback(
  req: Request,
  res: Response,
): Promise<void> {
  const code = typeof req.query.code === "string" ? req.query.code : "";
  const state = typeof req.query.state === "string" ? req.query.state : "";
  try {
    if (!code || !state) throw new InvalidGoogleStateError();
    const userId = verifyState(state);
    await exchangeCode(userId, code, state);
    res.redirect(frontendSettingsUrl("google=connected"));
  } catch (err) {
    if (
      err instanceof GoogleNotConfiguredError ||
      err instanceof GoogleDisconnectedError ||
      err instanceof InvalidGoogleStateError
    ) {
      res.redirect(frontendSettingsUrl("google=error"));
      return;
    }
    res.redirect(frontendSettingsUrl("google=error"));
  }
}

/** GET /api/v1/google/status - connection summary, never any token. */
export async function googleStatus(req: Request, res: Response): Promise<void> {
  const status = await getGoogleStatus(req.user!.userId);
  res.json({ success: true, data: status });
}

/** POST /api/v1/google/disconnect - revoke at Google, clear stored token. */
export async function disconnect(req: Request, res: Response): Promise<void> {
  await disconnectGoogle(req.user!.userId);
  const status = await getGoogleStatus(req.user!.userId);
  res.json({ success: true, data: status });
}

/** GET /api/v1/google/picker-token - short-lived token for the client Picker. */
export async function pickerToken(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.user!.userId;
    // AUD-33(b): only mint a browser token for a connection that is
    // actually connected AND granted drive.file. getAccessToken
    // re-checks status + stored token, but this explicit status/scope
    // gate keeps the Picker contract honest: not-connected (or a
    // grant without Drive) answers 409 GOOGLE_DISCONNECTED via
    // sendGoogleError instead of minting a token the Picker cannot use.
    //
    // Residual AUD-33 risk (accepted - see google-connection.service.ts
    // header): the minted token is a FULL connection access token.
    // Google grants are all-or-nothing per connection (one refresh
    // token carrying every consented scope) and access tokens cannot
    // be down-scoped server-side, so for a Gmail-connected user this
    // browser token also carries the Gmail scopes until it expires
    // (~1h) - an app-origin XSS could abuse it against Gmail. No
    // separate OAuth grant is attempted (per AUD-33 scope note).
    // Mitigations in place: authenticated, rate-limited route
    // (google.routes.ts), minted on demand only, short token lifetime.
    const status = await getGoogleStatus(userId);
    if (!status.configured) throw new GoogleNotConfiguredError();
    if (!status.connected || !status.scopes.includes(DRIVE_FILE_SCOPE)) {
      throw new GoogleDisconnectedError(
        "Google Drive is not connected. Connect Google Drive to use the file picker.",
      );
    }
    const accessToken = await getAccessToken(userId);
    res.json({ success: true, data: { accessToken } });
  } catch (err) {
    sendGoogleError(res, err);
  }
}

/**
 * POST /api/v1/google/import { fileId } - export a Picker-granted Doc
 * as DOCX, extract text, and populate the profile through the same
 * parse path as uploads (#17 DOCX path). Also stores the exported
 * DOCX as the user's DOCX master (Cloudinary, or data-URL fallback),
 * so imported Docs work with design-preserving tailoring. The source
 * Google Doc is read-only here - never written to.
 */
export async function importFromGoogle(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const userId = req.user!.userId;
    const fileId = req.body.fileId as string;
    const client = await getAuthedClient(userId);
    const buffer = await exportFileAsDocx(client, fileId);

    let xml: string;
    try {
      xml = readDocxDocumentXml(buffer);
    } catch {
      res.status(400).json({
        success: false,
        error: {
          code: "GOOGLE_INVALID_DOCX",
          message: "Could not read that Google file as a document.",
        },
      });
      return;
    }
    const text = extractDocxText(xml);
    if (!text.trim()) {
      res.status(400).json({
        success: false,
        error: {
          code: "GOOGLE_DOC_EMPTY",
          message: "No text could be extracted from that Google Doc.",
        },
      });
      return;
    }

    const parsedData = await parseResumeText(text);
    const profile = await upsertProfileFromParsed(userId, parsedData);

    const nextVersion = (await Resume.countDocuments({ userId })) + 1;
    const versionLabel = `google_import_v${nextVersion}`;
    const docxUrl =
      config.cloudinary.cloudName && config.cloudinary.apiKey
        ? await uploadToCloudinary(buffer, versionLabel, "docx")
        : DOCX_DATA_URL_PREFIX + buffer.toString("base64");

    const resume = await Resume.create({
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

    res.status(201).json({
      success: true,
      data: {
        profile,
        resume,
        message: "Google Doc imported into your profile.",
      },
    });
  } catch (err) {
    sendGoogleError(res, err);
  }
}

/**
 * POST /api/v1/google/export/:id - render this resume's tailored DOCX
 * bytes (#17 path) and create a NEW Google Doc copy from them; the
 * resulting link is stored on the Resume version. Requires a DOCX
 * master (same precondition as POST /resumes/:id/docx).
 */
export async function exportToGoogle(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const userId = req.user!.userId;
    const resume = await Resume.findOne({
      _id: req.params.id,
      userId,
    }).exec();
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

    let buffer: Buffer;
    try {
      buffer = await renderTailoredDocxBuffer(userId, resume);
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

    const client = await getAuthedClient(userId);
    const created = await createDocFromDocx(
      client,
      buffer,
      resume.versionLabel || "JobTailor tailored resume",
    );

    await Resume.updateOne(
      { _id: resume._id, userId },
      {
        $set: {
          googleDocId: created.id,
          googleDocUrl: created.webViewLink ?? undefined,
          googleExportedAt: new Date(),
        },
      },
    ).exec();

    res.json({
      success: true,
      data: {
        resumeId: String(resume._id),
        googleDocId: created.id,
        googleDocUrl: created.webViewLink,
      },
    });
  } catch (err) {
    sendGoogleError(res, err);
  }
}
