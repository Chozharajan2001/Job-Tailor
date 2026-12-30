import mongoose, { Schema, Types, Document } from "mongoose";

export interface IDailyGoals {
  /** Job-linked resumes tailored per day (gentle default: 1). */
  tailored: number;
  /** Applications reaching "applied" per day (gentle default: 1). */
  applied: number;
}

export interface IGamificationProfile extends Document {
  userId: Types.ObjectId;
  /** One-click opt-out: hides the dashboard surface and stops awards. */
  optOut: boolean;
  dailyGoals: IDailyGoals;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Per-user gamification settings (#22): opt-out flag + user-settable
 * daily goals. Points/badges themselves live in the append-only ledger
 * and EarnedBadge collections; this document only holds preferences.
 */
const gamificationProfileSchema = new Schema<IGamificationProfile>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    optOut: { type: Boolean, default: false },
    dailyGoals: {
      tailored: { type: Number, default: 1, min: 0 },
      applied: { type: Number, default: 1, min: 0 },
    },
  },
  { timestamps: true },
);

export const GamificationProfile = mongoose.model<IGamificationProfile>(
  "GamificationProfile",
  gamificationProfileSchema,
);
