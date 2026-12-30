import mongoose, { Schema, Types, Document } from "mongoose";
import type { GamificationEventType } from "./PointsLedger.model.js";

export interface ISeasonArchive extends Document {
  userId: Types.ObjectId;
  seasonId: string;
  totalPoints: number;
  countsByType: Partial<Record<GamificationEventType, number>>;
  badgesEarned: string[];
  archivedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Archived season summaries (#22), written by the rollover job when a
 * season ends. One row per (user, season) ? the unique index plus
 * $setOnInsert upserts make rollover idempotent: running it twice (or on
 * every boot + daily cron) archives the same summary once. The points
 * ledger itself is never touched by rollover.
 */
const seasonArchiveSchema = new Schema<ISeasonArchive>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    seasonId: { type: String, required: true },
    totalPoints: { type: Number, required: true, min: 0 },
    countsByType: { type: Schema.Types.Mixed, default: {} },
    badgesEarned: [{ type: String }],
    archivedAt: { type: Date, required: true },
  },
  { timestamps: true },
);

seasonArchiveSchema.index({ userId: 1, seasonId: 1 }, { unique: true });

export const SeasonArchive = mongoose.model<ISeasonArchive>(
  "SeasonArchive",
  seasonArchiveSchema,
);
