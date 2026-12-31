import { Request, Response } from "express";
import {
  createAnswer,
  deleteAllAnswers,
  deleteAnswer,
  entryToClient,
  listAnswers,
  matchAnswer,
  updateAnswer,
  AnswerNotFoundError,
  InvalidAnswerInputError,
  SensitiveAnswerError,
} from "../services/answer-vault.service.js";

/**
 * Learned Answers Vault API (#19).
 * Explicit learn paths only (Settings UI now; extension corrections
 * under #14) - nothing is stored silently. Match returns the best
 * scoped answer with provenance, or { match: null } below threshold.
 */
function sendVaultError(res: Response, err: unknown): void {
  if (err instanceof SensitiveAnswerError) {
    res.status(400).json({
      success: false,
      error: { code: err.code, message: err.message },
    });
    return;
  }
  if (err instanceof InvalidAnswerInputError) {
    res.status(400).json({
      success: false,
      error: { code: err.code, message: err.message },
    });
    return;
  }
  if (err instanceof AnswerNotFoundError) {
    res.status(404).json({
      success: false,
      error: { code: err.code, message: err.message },
    });
    return;
  }
  throw err;
}

/** GET /api/v1/answers - the user's saved answers (newest first). */
export async function listAnswersHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const limit = Number(req.query.limit);
  const skip = Number(req.query.skip);
  const entries = await listAnswers(req.user!.userId, {
    limit: Number.isFinite(limit) && limit > 0 ? limit : undefined,
    skip: Number.isFinite(skip) && skip > 0 ? skip : undefined,
  });
  res.json({ success: true, data: entries.map(entryToClient) });
}

/** GET /api/v1/answers/export - every entry as one JSON document. */
export async function exportAnswers(
  req: Request,
  res: Response,
): Promise<void> {
  // AUD-38 (Batch E): export must exceed the list bound — page through
  // in max-size windows until a short page ends the vault.
  const PAGE = 1000;
  const entries = [];
  for (let skip = 0; ; skip += PAGE) {
    const page = await listAnswers(req.user!.userId, { limit: PAGE, skip });
    entries.push(...page);
    if (page.length < PAGE) break;
  }
  res.json({ success: true, data: entries.map(entryToClient) });
}

/** POST /api/v1/answers - explicitly remember one answer. */
export async function createAnswerHandler(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const entry = await createAnswer(req.user!.userId, req.body);
    res.status(201).json({ success: true, data: entryToClient(entry) });
  } catch (err) {
    sendVaultError(res, err);
  }
}

/** PUT /api/v1/answers/:id - edit (also re-affirms staleness snapshot). */
export async function updateAnswerHandler(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const entry = await updateAnswer(
      req.user!.userId,
      String(req.params.id),
      req.body,
    );
    res.json({ success: true, data: entryToClient(entry) });
  } catch (err) {
    sendVaultError(res, err);
  }
}

/** DELETE /api/v1/answers/:id - remove one saved answer. */
export async function deleteAnswerHandler(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    await deleteAnswer(req.user!.userId, String(req.params.id));
    res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    sendVaultError(res, err);
  }
}

/** DELETE /api/v1/answers - remove every saved answer for the user. */
export async function deleteAllAnswersHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const deleted = await deleteAllAnswers(req.user!.userId);
  res.json({ success: true, data: { deleted } });
}

/**
 * POST /api/v1/answers/match { question, company?, jobId? }
 * Best scoped answer for a possibly reworded question, with
 * provenance; { match: null } when nothing clears the threshold.
 */
export async function matchAnswerHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const result = await matchAnswer(req.user!.userId, req.body);
  if (!result) {
    res.json({ success: true, data: { match: null } });
    return;
  }
  res.json({
    success: true,
    data: {
      match: entryToClient(result.entry),
      score: result.score,
    },
  });
}
