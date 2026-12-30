import mongoose, { Schema, Types, Document } from "mongoose";

export type GamificationEventType =
  | "resume_tailored"
  | "application_applied"
  | "outcome_interview"
  | "outcome_offer";

export interface IPointsLedgerEntry extends Document {
  userId: Types.ObjectId;
  /** Idempotency key, unique across the collection: a given real-world
   * event (one tailored resume, one application reaching "applied", ...)
   * can mint points exactly once, however many times the hook fires. */
  eventKey: string;
  eventType: GamificationEventType;
  points: number;
  /** Calendar-quarter bucket the points belong to, e.g. "2026-Q4" (UTC). */
  seasonId: string;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Append-only points ledger (#22). Rows are inserted by the gamification
 * service from verified server-side events only (job-linked resume
 * tailored, application/applied transitions, interview/offer outcomes);
 * nothing updates or deletes them, and there is no client-facing write
 * path. Counters (season points, streak, today) are derived from this
 * ledger at read time, so history survives season rollover untouched.
 */
const pointsLedgerSchema = new Schema<IPointsLedgerEntry>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    eventKey: { type: String, required: true, unique: true },
    eventType: {
      type: String,
      enum: [
        "resume_tailored",
        "application_applied",
        "outcome_interview",
        "outcome_offer",
      ],
      required: true,
    },
    points: { type: Number, required: true, min: 0 },
    seasonId: { type: String, required: true },
  },
  { timestamps: true },
);

pointsLedgerSchema.index({ userId: 1, seasonId: 1 });
pointsLedgerSchema.index({ userId: 1, eventType: 1, createdAt: 1 });

export const PointsLedger = mongoose.model<IPointsLedgerEntry>(
  "PointsLedger",
  pointsLedgerSchema,
);
