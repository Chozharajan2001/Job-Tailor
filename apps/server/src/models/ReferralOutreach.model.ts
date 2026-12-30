import mongoose, { Schema, Types, Document } from "mongoose";

/**
 * One outreach effort toward one contact for one job (#15 JobPilot).
 * The user approves the composed pitch before anything is sent;
 * Gmail scopes/thread ids and open/click tracking land here once
 * sent. Status is separate from Application status by design - an
 * outreach may optionally link to an Application by applicationId.
 *
 * State machine: draft -> approved -> sent -> replied_positive |
 * replied_negative | replied_question; sent -> follow_up_due ->
 * follow_up_sent (-> replied_*); any -> closed.
 */
export type ReferralOutreachStatus =
  | "draft"
  | "approved"
  | "sent"
  | "replied_positive"
  | "replied_negative"
  | "replied_question"
  | "follow_up_due"
  | "follow_up_sent"
  | "closed";

export interface IReferralOutreach extends Document {
  userId: Types.ObjectId;
  contactId: Types.ObjectId;
  jobId?: Types.ObjectId;
  applicationId?: Types.ObjectId;
  status: ReferralOutreachStatus;
  subject: string;
  body: string;
  /** Follow-up pitch created on demand; sent only via send-follow-up. */
  followUpBody?: string;
  /** Draft answer to a "question" reply, composed from the profile. Requires approval via follow-up send - never auto-sent. */
  autoAnswerBody?: string;
  gmailMessageId?: string;
  gmailThreadId?: string;
  gmailDraftId?: string;
  /** Unguessable token scoping the public open/click tracking beacons. */
  trackingToken: string;
  openCount: number;
  clickCount: number;
  firstOpenedAt?: Date;
  lastOpenedAt?: Date;
  firstClickedAt?: Date;
  lastClickedAt?: Date;
  attachmentAttached: boolean;
  sentAt?: Date;
  followUpDueAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const referralOutreachSchema = new Schema<IReferralOutreach>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    contactId: {
      type: Schema.Types.ObjectId,
      ref: "ReferralContact",
      required: true,
    },
    jobId: { type: Schema.Types.ObjectId, ref: "Job" },
    applicationId: { type: Schema.Types.ObjectId, ref: "Application" },
    status: {
      type: String,
      enum: [
        "draft",
        "approved",
        "sent",
        "replied_positive",
        "replied_negative",
        "replied_question",
        "follow_up_due",
        "follow_up_sent",
        "closed",
      ],
      default: "draft",
    },
    subject: { type: String, required: true, trim: true, maxlength: 300 },
    body: { type: String, required: true, trim: true, maxlength: 6000 },
    followUpBody: { type: String, trim: true, maxlength: 6000 },
    autoAnswerBody: { type: String, trim: true, maxlength: 6000 },
    gmailMessageId: { type: String },
    gmailThreadId: { type: String },
    gmailDraftId: { type: String },
    trackingToken: { type: String, required: true, unique: true },
    openCount: { type: Number, default: 0, min: 0 },
    clickCount: { type: Number, default: 0, min: 0 },
    firstOpenedAt: { type: Date },
    lastOpenedAt: { type: Date },
    firstClickedAt: { type: Date },
    lastClickedAt: { type: Date },
    attachmentAttached: { type: Boolean, default: false },
    sentAt: { type: Date },
    followUpDueAt: { type: Date },
  },
  { timestamps: true },
);

export const ReferralOutreach = mongoose.model<IReferralOutreach>(
  "ReferralOutreach",
  referralOutreachSchema,
);
