import mongoose, { Schema, Types, Document } from "mongoose";

/**
 * Conversation thread for one outreach (#15 JobPilot): the exact
 * outbound pitch/follow-ups and every inbound reply polled from
 * Gmail, in order, with the classifier verdict on inbound messages.
 * One thread per outreach (outreachId unique).
 */
export type OutreachMessageDirection = "out" | "in";
export type ReplyClassification = "positive" | "negative" | "question";

export interface IOutreachMessage {
  direction: OutreachMessageDirection;
  body: string;
  gmailMessageId?: string;
  classification?: ReplyClassification;
  createdAt: Date;
}

export interface IOutreachThread extends Document {
  outreachId: Types.ObjectId;
  userId: Types.ObjectId;
  messages: IOutreachMessage[];
  createdAt: Date;
  updatedAt: Date;
}

const outreachMessageSchema = new Schema<IOutreachMessage>(
  {
    direction: { type: String, enum: ["out", "in"], required: true },
    body: { type: String, required: true, trim: true },
    gmailMessageId: { type: String },
    classification: {
      type: String,
      enum: ["positive", "negative", "question"],
    },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const outreachThreadSchema = new Schema<IOutreachThread>(
  {
    outreachId: {
      type: Schema.Types.ObjectId,
      ref: "ReferralOutreach",
      required: true,
      unique: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    messages: { type: [outreachMessageSchema], default: [] },
  },
  { timestamps: true },
);

export const OutreachThread = mongoose.model<IOutreachThread>(
  "OutreachThread",
  outreachThreadSchema,
);
