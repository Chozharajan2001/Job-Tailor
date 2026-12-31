import { Types } from "mongoose";
import {
  AnswerVault,
  type IAnswerVaultEntry,
} from "../models/AnswerVault.model.js";
import { Profile } from "../models/Profile.model.js";

/**
 * Learned Answers Vault service (#19).
 *
 * Matching is a deterministic, hermetic fuzzy matcher (normalized
 * token sets + a small synonym map + containment scoring) behind a
 * pure function, so behaviour is pinned by golden tests with no live
 * AI/embedding calls. Scope precedence: job > company > global.
 * Nothing is learned silently: writes happen only through the
 * explicit create/update paths, and the sensitive-field denylist runs
 * on every write before anything is persisted.
 */
export class SensitiveAnswerError extends Error {
  readonly code = "VAULT_SENSITIVE_FIELD";
  constructor(detail: string) {
    super(
      `This question touches a sensitive field (${detail}) and is never stored in the answer vault.`,
    );
    this.name = "SensitiveAnswerError";
  }
}

export class InvalidAnswerInputError extends Error {
  readonly code = "ANSWER_INVALID_INPUT";
  constructor(message: string) {
    super(message);
    this.name = "InvalidAnswerInputError";
  }
}

export class AnswerNotFoundError extends Error {
  readonly code = "ANSWER_NOT_FOUND";
  constructor() {
    super("Saved answer not found.");
    this.name = "AnswerNotFoundError";
  }
}

// --- Normalization + matcher -------------------------------------------

export function normalizeQuestion(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STOPWORDS = new Set([
  "a",
  "an",
  "the",
  "to",
  "for",
  "of",
  "you",
  "your",
  "yours",
  "me",
  "us",
  "please",
  "is",
  "are",
  "was",
  "were",
  "do",
  "does",
  "did",
  "can",
  "could",
  "would",
  "will",
  "this",
  "that",
  "here",
  "there",
  "it",
  "me",
  "tell",
  "about",
  "and",
  "or",
  "in",
  "on",
  "at",
]);

/** Small synonym canonicalization for common application phrasings. */
const SYNONYMS: Record<string, string> = {
  join: "join",
  joining: "join",
  joined: "join",
  apply: "join",
  applying: "join",
  applied: "join",
  application: "join",
  interested: "interest",
  interest: "interest",
  role: "role",
  position: "role",
  job: "role",
  company: "company",
  organization: "company",
  organisation: "company",
  firm: "company",
  experience: "experience",
  experienced: "experience",
  relocate: "relocate",
  relocation: "relocate",
  willing: "willing",
  available: "available",
  availability: "available",
};

export function tokenizeQuestion(normalized: string): Set<string> {
  const tokens = new Set<string>();
  for (const raw of normalized.split(" ").filter(Boolean)) {
    if (STOPWORDS.has(raw)) continue;
    tokens.add(SYNONYMS[raw] ?? raw);
  }
  return tokens;
}

/** Minimum match score for a vault hit. Pinned by golden tests. */
export const MATCH_THRESHOLD = 0.55;

/**
 * Similarity in [0,1]: max of Jaccard and a discounted containment
 * score, so "Tell me about yourself" still matches the same question
 * with a polite extra word ("...briefly") without letting a single
 * shared generic word ("role") trigger a hit.
 */
export function questionSimilarity(a: string, b: string): number {
  const setA = tokenizeQuestion(normalizeQuestion(a));
  const setB = tokenizeQuestion(normalizeQuestion(b));
  if (setA.size === 0 || setB.size === 0) return 0;
  if (normalizeQuestion(a) === normalizeQuestion(b)) return 1;
  let intersection = 0;
  for (const t of setA) if (setB.has(t)) intersection += 1;
  if (intersection === 0) return 0;
  const union = setA.size + setB.size - intersection;
  const jaccard = intersection / union;
  const containment = intersection / Math.min(setA.size, setB.size);
  return Math.max(jaccard, containment * 0.9);
}

// --- Sensitive-field denylist -------------------------------------------

const SENSITIVE_PATTERNS: Array<{ label: string; pattern: RegExp }> = [
  {
    label: "government ID",
    pattern:
      /\b(ssn|social security|national id|government id|govt id|aadhaar|pan card|passport number)\b/,
  },
  {
    label: "bank details",
    pattern: /\b(bank account|account number|routing number|sort code|iban)\b/,
  },
  // Date of birth deliberately NOT denylisted (owner decision 2026-12-30): DOB is fillable/learnable; every other sensitive class stays hard-blocked.
  {
    label: "salary/compensation",
    pattern: /\b(salary|compensation|expected ctc|current ctc|expected pay)\b/,
  },
  {
    label: "credentials/payment",
    pattern: /\b(password|passcode|cvv|card number|credit card|pin number)\b/,
  },
];

const SENSITIVE_ANSWER_PATTERNS: Array<{ label: string; pattern: RegExp }> = [
  { label: "government ID value", pattern: /\b\d{3}-\d{2}-\d{4}\b/ },
  {
    label: "credentials/payment",
    pattern: /\b(password\s*(is|:|=)|cvv\s*\d{3})\b/i,
  },
];

export function assertNotSensitive(question: string, answer: string): void {
  const normalized = normalizeQuestion(question);
  for (const { label, pattern } of SENSITIVE_PATTERNS) {
    if (pattern.test(normalized)) throw new SensitiveAnswerError(label);
  }
  for (const { label, pattern } of SENSITIVE_ANSWER_PATTERNS) {
    if (pattern.test(answer)) throw new SensitiveAnswerError(label);
  }
}

// --- CRUD -----------------------------------------------------------------

export interface AnswerInput {
  question: string;
  answer: string;
  scope?: "global" | "company" | "job";
  scopeId?: string;
  source?: "user-typed" | "correction" | "ai-suggested";
}

function normalizeScopeId(
  scope: string,
  scopeId: string | undefined,
): string | undefined {
  if (scope === "global") return undefined;
  const id = (scopeId ?? "").trim();
  if (!id) {
    throw new InvalidAnswerInputError(
      "scopeId is required for company/job scoped answers.",
    );
  }
  return scope === "company" ? normalizeQuestion(id) : id;
}

async function currentProfileUpdatedAt(
  userId: string,
): Promise<Date | undefined> {
  const profile = await Profile.findOne({ userId })
    .select("updatedAt")
    .lean()
    .exec();
  return profile?.updatedAt ?? undefined;
}

export async function createAnswer(
  userId: string,
  input: AnswerInput,
): Promise<IAnswerVaultEntry> {
  assertNotSensitive(input.question, input.answer);
  const scope = input.scope ?? "global";
  const scopeId = normalizeScopeId(scope, input.scopeId);
  const normalizedQuestion = normalizeQuestion(input.question);
  const profileUpdatedAt = await currentProfileUpdatedAt(userId);
  return AnswerVault.create({
    userId,
    question: input.question.trim(),
    normalizedQuestion,
    answer: input.answer.trim(),
    scope,
    scopeId,
    source: input.source ?? "user-typed",
    profileUpdatedAt,
  });
}

/** Plain-object shape of a vault entry (Mongoose doc or lean result). */
export interface LeanAnswerEntry {
  _id: Types.ObjectId | string;
  question: string;
  normalizedQuestion: string;
  answer: string;
  scope: "global" | "company" | "job";
  scopeId?: string;
  source: "user-typed" | "correction" | "ai-suggested";
  usageCount: number;
  lastUsedAt?: Date;
  profileUpdatedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface ListAnswersOptions {
  limit?: number;
  skip?: number;
}

// AUD-38: bounded list window (default 500, hard cap 1000). The
// settings UI lists the whole vault, but a personal vault beyond a
// few hundred entries is unrealistic, so the bounded default
// preserves today's results while capping response size for
// pathological histories. Callers may page with limit/skip.
const ANSWERS_DEFAULT_LIMIT = 500;
const ANSWERS_MAX_LIMIT = 1000;

export async function listAnswers(
  userId: string,
  options: ListAnswersOptions = {},
): Promise<LeanAnswerEntry[]> {
  const limit =
    Number.isInteger(options.limit) && (options.limit as number) > 0
      ? Math.min(options.limit as number, ANSWERS_MAX_LIMIT)
      : ANSWERS_DEFAULT_LIMIT;
  const skip =
    Number.isInteger(options.skip) && (options.skip as number) > 0
      ? (options.skip as number)
      : 0;
  const entries = await AnswerVault.find({ userId })
    .sort({ updatedAt: -1 })
    .skip(skip)
    .limit(limit)
    .lean()
    .exec();
  return entries as unknown as LeanAnswerEntry[];
}

export async function updateAnswer(
  userId: string,
  id: string,
  input: Partial<AnswerInput>,
): Promise<IAnswerVaultEntry> {
  const entry = await AnswerVault.findOne({ _id: id, userId }).exec();
  if (!entry) throw new AnswerNotFoundError();
  const question = input.question ?? entry.question;
  const answer = input.answer ?? entry.answer;
  assertNotSensitive(question, answer);
  const scope = input.scope ?? entry.scope;
  let scopeId = entry.scopeId;
  if (input.scopeId !== undefined || input.scope !== undefined) {
    scopeId = normalizeScopeId(scope, input.scopeId ?? entry.scopeId);
  }
  entry.question = question.trim();
  entry.normalizedQuestion = normalizeQuestion(question);
  entry.answer = answer.trim();
  entry.scope = scope;
  entry.scopeId = scopeId;
  if (input.source) entry.source = input.source;
  // An explicit edit re-affirms the entry against the current profile.
  entry.profileUpdatedAt = await currentProfileUpdatedAt(userId);
  await entry.save();
  return entry;
}

export async function deleteAnswer(userId: string, id: string): Promise<void> {
  const res = await AnswerVault.deleteOne({ _id: id, userId }).exec();
  if (res.deletedCount === 0) throw new AnswerNotFoundError();
}

/** Delete every vault entry for the user; returns how many were removed. */
export async function deleteAllAnswers(userId: string): Promise<number> {
  const res = await AnswerVault.deleteMany({ userId }).exec();
  return res.deletedCount ?? 0;
}

// --- Matching --------------------------------------------------------------

export interface MatchInput {
  question: string;
  company?: string;
  jobId?: string;
}

export interface MatchResult {
  entry: LeanAnswerEntry;
  score: number;
}

function isStale(
  entry: LeanAnswerEntry,
  profileUpdatedAt: Date | undefined,
): boolean {
  if (entry.source === "user-typed") return false;
  if (!profileUpdatedAt || !entry.profileUpdatedAt) return false;
  return profileUpdatedAt.getTime() > entry.profileUpdatedAt.getTime();
}

/**
 * Find the best vault answer for a (possibly reworded) question.
 * Scope precedence job > company > global; within a scope the best
 * score wins (ties: most used, then most recently updated). A hit
 * increments usageCount/lastUsedAt exactly once.
 */
export async function matchAnswer(
  userId: string,
  input: MatchInput,
): Promise<MatchResult | null> {
  const entries = await AnswerVault.find({ userId }).lean().exec();
  if (entries.length === 0) return null;
  const profileUpdatedAt = await currentProfileUpdatedAt(userId);
  const companyKey = input.company
    ? normalizeQuestion(input.company)
    : undefined;

  const eligible = entries.filter((e) => {
    if (isStale(e as LeanAnswerEntry, profileUpdatedAt)) return false;
    if (e.scope === "global") return true;
    if (e.scope === "company")
      return Boolean(companyKey) && e.scopeId === companyKey;
    if (e.scope === "job")
      return Boolean(input.jobId) && e.scopeId === input.jobId;
    return false;
  });

  const scored = eligible
    .map((entry) => ({
      entry: entry as unknown as LeanAnswerEntry,
      score: questionSimilarity(input.question, entry.question),
    }))
    .filter((s) => s.score >= MATCH_THRESHOLD);
  if (scored.length === 0) return null;

  const scopeRank = (scope: string): number =>
    scope === "job" ? 0 : scope === "company" ? 1 : 2;
  scored.sort((a, b) => {
    const rank = scopeRank(a.entry.scope) - scopeRank(b.entry.scope);
    if (rank !== 0) return rank;
    if (b.score !== a.score) return b.score - a.score;
    if (b.entry.usageCount !== a.entry.usageCount)
      return b.entry.usageCount - a.entry.usageCount;
    return (
      new Date(b.entry.updatedAt).getTime() -
      new Date(a.entry.updatedAt).getTime()
    );
  });

  const best = scored[0];
  const usedAt = new Date();
  await AnswerVault.updateOne(
    { _id: best.entry._id, userId },
    { $inc: { usageCount: 1 }, $set: { lastUsedAt: usedAt } },
  ).exec();
  // Reflect the increment locally so the response is not a stale snapshot.
  best.entry.usageCount += 1;
  best.entry.lastUsedAt = usedAt;
  return best;
}

export function entryToClient(
  e: LeanAnswerEntry | IAnswerVaultEntry,
): Record<string, unknown> {
  return {
    id: String(e._id),
    question: e.question,
    answer: e.answer,
    scope: e.scope,
    scopeId: e.scopeId ?? null,
    source: e.source,
    usageCount: e.usageCount,
    lastUsedAt: e.lastUsedAt ?? null,
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
  };
}
