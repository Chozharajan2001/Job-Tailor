import mongoose, { Schema, Types, Document } from "mongoose";

/**
 * Referral contact pool (#15 JobPilot): people who might refer the
 * user into a company - imported from a LinkedIn connections CSV
 * export, past outreach history, or added manually (a LinkedIn
 * profile URL pasted by hand is the manual profile import path;
 * no LinkedIn scraping exists anywhere in this codebase).
 */
export type ReferralContactSource = "manual" | "linkedin-csv";

export interface IReferralContact extends Document {
  userId: Types.ObjectId;
  firstName: string;
  lastName?: string;
  email?: string;
  linkedinUrl?: string;
  company?: string;
  title?: string;
  notes?: string;
  source: ReferralContactSource;
  /** Set on first outreach send; used by the finder as history signal. */
  lastContactedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const referralContactSchema = new Schema<IReferralContact>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    firstName: { type: String, required: true, trim: true, maxlength: 120 },
    lastName: { type: String, trim: true, maxlength: 120 },
    email: { type: String, trim: true, lowercase: true, maxlength: 320 },
    linkedinUrl: { type: String, trim: true, maxlength: 500 },
    company: { type: String, trim: true, maxlength: 200 },
    title: { type: String, trim: true, maxlength: 200 },
    notes: { type: String, trim: true, maxlength: 2000 },
    source: {
      type: String,
      enum: ["manual", "linkedin-csv"],
      default: "manual",
    },
    lastContactedAt: { type: Date },
  },
  { timestamps: true },
);

export const ReferralContact = mongoose.model<IReferralContact>(
  "ReferralContact",
  referralContactSchema,
);
