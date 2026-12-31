import mongoose, { Schema, Types, Document } from "mongoose";

export interface IParsedJD {
  summary: string;
  seniorityLevel: "entry" | "mid" | "senior" | "staff" | "principal";
  focusWeights: {
    frontend: number;
    backend: number;
    devops: number;
    ai: number;
    mobile: number;
  };
  requiredSkills: string[];
  preferredSkills: string[];
  responsibilities: string[];
  qualifications: string[];
  niceToHaves: string[];
  tone: "formal" | "casual" | "technical" | "corporate";
}

export interface INote {
  id: string;
  content: string;
  createdAt: Date;
}

export interface IJob extends Document {
  userId: Types.ObjectId;
  companyName: string;
  jobTitle: string;
  jobLink?: string;
  location: string;
  workType: "remote" | "hybrid" | "onsite";
  employmentType: "full-time" | "part-time" | "contract" | "internship";
  salaryRange?: { min: number; max: number; currency: string };
  postedDate?: Date;
  jdRawText: string;
  parsedJD: IParsedJD | null;
  attachedResumeId?: Types.ObjectId;
  status:
    | "saved"
    | "applied"
    | "screening"
    | "interview"
    | "offer"
    | "rejected"
    | "withdrawn";
  notes: INote[];
  appliedDate?: Date;
  savedAt: Date;
  updatedAt: Date;
}

const parsedJDSchema = new Schema<IParsedJD>(
  {
    summary: { type: String, default: "" },
    seniorityLevel: {
      type: String,
      enum: ["entry", "mid", "senior", "staff", "principal"],
      default: "mid",
    },
    focusWeights: {
      frontend: { type: Number, default: 0 },
      backend: { type: Number, default: 0 },
      devops: { type: Number, default: 0 },
      ai: { type: Number, default: 0 },
      mobile: { type: Number, default: 0 },
    },
    requiredSkills: [{ type: String }],
    preferredSkills: [{ type: String }],
    responsibilities: [{ type: String }],
    qualifications: [{ type: String }],
    niceToHaves: [{ type: String }],
    tone: {
      type: String,
      enum: ["formal", "casual", "technical", "corporate"],
      default: "technical",
    },
  },
  { _id: false },
);

const noteSchema = new Schema<INote>(
  {
    id: {
      type: String,
      required: true,
      default: () => new Types.ObjectId().toString(),
    },
    content: { type: String, required: true, trim: true },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const jobSchema = new Schema<IJob>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true }, // index: true removed - compound indexes below cover this

    // Company info - Only jobTitle is required
    companyName: { type: String, trim: true, default: "" },
    jobTitle: {
      type: String,
      required: [true, "Job title is required"],
      trim: true,
    },
    jobLink: { type: String },
    location: { type: String, default: "" },
    workType: {
      type: String,
      enum: ["remote", "hybrid", "onsite"],
      default: "remote",
    },
    employmentType: {
      type: String,
      enum: ["full-time", "part-time", "contract", "internship"],
      default: "full-time",
    },
    salaryRange: {
      min: Number,
      max: Number,
      currency: { type: String, default: "USD" },
    },
    postedDate: Date,

    // Job Description - Optional (can be added later)
    jdRawText: { type: String, default: "" },
    parsedJD: parsedJDSchema,

    // Job-specific resume attachment (uploaded when creating job)
    attachedResumeId: { type: Schema.Types.ObjectId, ref: "Resume" },

    // Pipeline status - Moved to Application model conceptually, but kept here for backward compatibility
    status: {
      type: String,
      enum: [
        "saved",
        "applied",
        "screening",
        "interview",
        "offer",
        "rejected",
        "withdrawn",
      ],
      default: "saved",
      index: true,
    },
    notes: [noteSchema],
    appliedDate: Date,
    // H4 fix (2026-09-27): savedAt existed in the interface, the compound
    // index, and the default list sort — but not in the schema, so strict
    // mode never persisted it and pagination over "newest first" was
    // non-deterministic. Default = creation time.
    savedAt: { type: Date, default: Date.now },
  },
  {
    timestamps: true,
  },
);

// Compound index for user's filtered queries
jobSchema.index({ userId: 1, status: 1 });
jobSchema.index({ userId: 1, savedAt: -1 });

// AUD-32 backstop for the extension find-then-create upsert
// (services/job-upsert.service.ts). Job is per-user (userId is required;
// see ADR-0001 two job universes: global CanonicalJob vs per-user Job),
// and the upsert already treats (userId, jobLink) as the Job identity --
// the same link legitimately repeats ACROSS users, never within one.
// Manual POST /jobs creation does not dedupe, so this index also makes a
// manual duplicate-link create fail with E11000 instead of silently
// minting a second Job for the same posting. The partial filter admits
// only non-empty string links (manual jobs may omit jobLink entirely);
// $type/$gt are used because $nin/$ne are not supported in partial-index
// expressions.
// MIGRATION RISK: if production already holds duplicate (userId, jobLink)
// rows (from the pre-fix race, or intentional manual duplicates), index
// creation FAILS at deploy. Dedupe first (keep one survivor per
// (userId, jobLink); repoint its Applications/Resumes) before shipping.
jobSchema.index(
  { userId: 1, jobLink: 1 },
  {
    unique: true,
    name: "userId_jobLink_unique",
    partialFilterExpression: {
      $and: [{ jobLink: { $type: "string" } }, { jobLink: { $gt: "" } }],
    },
  },
);

export const Job = mongoose.model<IJob>("Job", jobSchema);
