import mongoose, { Schema, Document, Types } from "mongoose";

export interface IJobInteractionLogDocument extends Document {
  userId: Types.ObjectId;
  canonicalJobId: Types.ObjectId;
  interactionType:
    | "click"
    | "import"
    | "flag_expired"
    | "flag_spam"
    | "dismiss"
    | "still_hiring";
  feedbackComment?: string;
  createdAt: Date;
}

const jobInteractionLogSchema = new Schema<IJobInteractionLogDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    canonicalJobId: {
      type: Schema.Types.ObjectId,
      ref: "CanonicalJob",
      required: true,
      index: true,
    },
    interactionType: {
      type: String,
      enum: [
        "click",
        "import",
        "flag_expired",
        "flag_spam",
        "dismiss",
        "still_hiring",
      ],
      required: true,
    },
    feedbackComment: {
      type: String,
      trim: true,
    },
  },
  {
    timestamps: {
      createdAt: true,
      updatedAt: false,
    },
  },
);

jobInteractionLogSchema.index({ createdAt: -1 });
// AUD-03 (audit 2026-12-31): one trust-affecting assertion per user per
// job, enforced by the DB (the service also dedups in code). Partial so
// click/import volume analytics stay repeatable.
jobInteractionLogSchema.index(
  { userId: 1, canonicalJobId: 1, interactionType: 1 },
  {
    unique: true,
    partialFilterExpression: {
      interactionType: { $in: ["flag_expired", "flag_spam", "still_hiring"] },
    },
  },
);

export const JobInteractionLog = mongoose.model<IJobInteractionLogDocument>(
  "JobInteractionLog",
  jobInteractionLogSchema,
);
