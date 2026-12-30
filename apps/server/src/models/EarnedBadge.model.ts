import mongoose, { Schema, Types, Document } from "mongoose";

export interface IEarnedBadge extends Document {
  userId: Types.ObjectId;
  badgeId: string;
  seasonId: string;
  earnedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Stored badge awards (#22). A badge is evaluated server-side when points
 * are awarded and recorded here exactly once per (user, badge, season) ?
 * the unique index makes re-evaluation a no-op. Badges are read from this
 * collection, never recomputed on read, so a season's badges survive rule
 * changes after the fact.
 */
const earnedBadgeSchema = new Schema<IEarnedBadge>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    badgeId: { type: String, required: true },
    seasonId: { type: String, required: true },
    earnedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

earnedBadgeSchema.index(
  { userId: 1, badgeId: 1, seasonId: 1 },
  { unique: true },
);
earnedBadgeSchema.index({ userId: 1, seasonId: 1 });

export const EarnedBadge = mongoose.model<IEarnedBadge>(
  "EarnedBadge",
  earnedBadgeSchema,
);
