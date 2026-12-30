import mongoose, { Schema, Types, Document } from "mongoose";

/**
 * Learned Answers Vault (#19): answers the user has explicitly
 * approved remembering, matched later when an application question
 * is reworded. Nothing is ever stored silently - entries are created
 * only through the explicit learn paths (Settings UI now, extension
 * corrections under #14), and sensitive-field questions are rejected
 * server-side before they can reach this collection.
 *
 * Scope precedence at match time: job > company > global.
 * `profileUpdatedAt` snapshots the master Profile's updatedAt when
 * the entry was last affirmed; non-user-typed entries go stale (and
 * stop matching) once the Profile changes after that snapshot.
 */
export type AnswerVaultScope = "global" | "company" | "job";
export type AnswerVaultSource = "user-typed" | "correction" | "ai-suggested";

export interface IAnswerVaultEntry extends Document {
  userId: Types.ObjectId;
  question: string;
  /** Lowercased/punctuation-stripped form used for matching. */
  normalizedQuestion: string;
  answer: string;
  scope: AnswerVaultScope;
  /** Company name (normalized) for scope=company, Job id for scope=job. */
  scopeId?: string;
  source: AnswerVaultSource;
  usageCount: number;
  lastUsedAt?: Date;
  profileUpdatedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const answerVaultSchema = new Schema<IAnswerVaultEntry>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    question: { type: String, required: true, trim: true, maxlength: 500 },
    normalizedQuestion: { type: String, required: true, trim: true },
    answer: { type: String, required: true, trim: true, maxlength: 4000 },
    scope: {
      type: String,
      enum: ["global", "company", "job"],
      default: "global",
    },
    scopeId: { type: String, trim: true },
    source: {
      type: String,
      enum: ["user-typed", "correction", "ai-suggested"],
      default: "user-typed",
    },
    usageCount: { type: Number, default: 0, min: 0 },
    lastUsedAt: { type: Date },
    profileUpdatedAt: { type: Date },
  },
  { timestamps: true },
);

// One entry per user + normalized question + scope bucket.
answerVaultSchema.index(
  { userId: 1, normalizedQuestion: 1, scope: 1, scopeId: 1 },
  { unique: true },
);

export const AnswerVault = mongoose.model<IAnswerVaultEntry>(
  "AnswerVault",
  answerVaultSchema,
);
