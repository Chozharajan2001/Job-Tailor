import mongoose, { Schema, Types, Document } from "mongoose";

export type EmailDigestFrequency = "daily" | "weekly" | "off";

export interface IEmailDigestPreferences {
  enabled: boolean;
  frequency: EmailDigestFrequency;
  lastSent?: Date;
}

export interface IDigestHistoryEntry {
  jobId: Types.ObjectId;
  sentAt: Date;
}

export interface IUser extends Document {
  email: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  role: "user" | "admin";
  isActive: boolean;
  tokenVersion: number;
  lastLoginAt?: Date;
  resetPasswordToken?: string;
  resetPasswordExpires?: Date;
  emailVerified: boolean;
  emailVerificationToken?: string;
  emailVerificationExpires?: Date;
  loginAttempts: number;
  lockUntil?: Date;
  lastFailedLogin?: Date;
  emailDigest: IEmailDigestPreferences;
  digestHistory: IDigestHistoryEntry[];
  activeSessions: Array<{
    sessionId: string;
    refreshTokenHash: string;
    prevRefreshTokenHash?: string;
    prevTokenRotatedAt?: Date;
    userAgent: string;
    ip: string;
    fingerprintHash?: string;
    createdAt: Date;
    lastUsedAt: Date;
  }>;
  createdAt: Date;
  updatedAt: Date;
}

const emailDigestSchema = new Schema<IEmailDigestPreferences>(
  {
    enabled: { type: Boolean, default: false },
    frequency: {
      type: String,
      enum: ["daily", "weekly", "off"],
      default: "weekly",
    },
    lastSent: { type: Date },
  },
  { _id: false },
);

const digestHistoryEntrySchema = new Schema<IDigestHistoryEntry>(
  {
    jobId: { type: Schema.Types.ObjectId, ref: "CanonicalJob", required: true },
    sentAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const userSchema = new Schema<IUser>(
  {
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: [true, "Password is required"],
      minlength: [60, "Password hash must be a valid bcrypt hash"],
      select: false, // Never include in queries by default
    },
    firstName: {
      type: String,
      required: [true, "First name is required"],
      trim: true,
      maxlength: 50,
    },
    lastName: {
      type: String,
      required: [true, "Last name is required"],
      trim: true,
      maxlength: 50,
    },
    role: {
      type: String,
      enum: ["user", "admin"],
      default: "user",
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    tokenVersion: {
      type: Number,
      default: 0,
    },
    lastLoginAt: {
      type: Date,
    },
    resetPasswordToken: {
      type: String,
    },
    resetPasswordExpires: {
      type: Date,
    },
    emailVerified: {
      type: Boolean,
      default: false,
    },
    emailVerificationToken: {
      type: String,
    },
    emailVerificationExpires: {
      type: Date,
    },
    loginAttempts: {
      type: Number,
      default: 0,
    },
    lockUntil: {
      type: Date,
    },
    lastFailedLogin: {
      type: Date,
    },
    emailDigest: {
      type: emailDigestSchema,
      default: () => ({ enabled: false, frequency: "weekly" as const }),
    },
    digestHistory: [digestHistoryEntrySchema],
    activeSessions: [
      {
        sessionId: { type: String, required: true },
        refreshTokenHash: { type: String, required: true },
        prevRefreshTokenHash: { type: String },
        prevTokenRotatedAt: { type: Date },
        userAgent: { type: String, required: true },
        ip: { type: String, required: true },
        fingerprintHash: { type: String },
        createdAt: { type: Date, default: Date.now },
        lastUsedAt: { type: Date, default: Date.now },
      },
    ],
  },
  {
    timestamps: true,
  },
);

// Sparse indexes for single-query lookups of hashed verification/reset tokens
userSchema.index({ emailVerificationToken: 1 }, { sparse: true });
userSchema.index({ resetPasswordToken: 1 }, { sparse: true });
// AUD-38: digest run query ({ "emailDigest.enabled": true,
// "emailDigest.frequency": { $in: [...] } } in email-digest.service).
// Partial so only opted-in users are indexed. Plain non-unique
// index: safe to build on a live collection.
userSchema.index(
  { "emailDigest.enabled": 1, "emailDigest.frequency": 1 },
  {
    name: "emailDigest_enabled_frequency",
    partialFilterExpression: { "emailDigest.enabled": true },
  },
);

export const User = mongoose.model<IUser>("User", userSchema);
