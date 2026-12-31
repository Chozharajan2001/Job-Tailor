import mongoose, { Schema, Types, Document } from "mongoose";

export interface IMatchedSkill {
  skill: string;
  presentInResume: boolean;
  presentInJD: boolean;
  weight: number;
}

export interface IMissingSkill {
  skill: string;
  required: boolean;
  suggestion: string;
}

export interface IWeakSkill {
  skill: string;
  userYearsExp: number;
  requiredYearsExp: number;
  gap: number;
  suggestion: string;
}

export interface IParsabilityResult {
  /** True when every expected section/skill/role survived PDF text extraction. */
  verified: boolean;
  checkedAt?: Date;
  sectionsFound: string[];
  sectionsMissing: string[];
  skillsFound: number;
  skillsTotal: number;
  issues: string[];
}

export interface IATSScore {
  overallScore: number;
  keywordMatchScore: number;
  semanticMatchScore: number;
  sectionCompletenessScore: number;
  formatScore: number;
  /** True when the LLM semantic phase failed and the score was computed
   *  from deterministic phases only (never fabricated). */
  semanticScoreDegraded?: boolean;
  /** Scoring engine version: 1 = token-set keyword phase, 2 = synonym-aware
   *  graded-credit keyword phase (2026-09 upgrade). Absent on scores stored
   *  before the field existed (treat as v1). */
  engineVersion?: number;
  /** Parsability check result (#9); absent until first checked. */
  parsability?: IParsabilityResult;
  breakdown: {
    matchedSkills: IMatchedSkill[];
    missingSkills: IMissingSkill[];
    weakSkills: IWeakSkill[];
    actionItems: string[];
  };
}

export type ResumeTemplateId =
  | "classic"
  | "modern"
  | "minimal"
  | "professional"
  | "compact";

export const RESUME_TEMPLATE_IDS: readonly ResumeTemplateId[] = [
  "classic",
  "modern",
  "minimal",
  "professional",
  "compact",
];

export const DEFAULT_RESUME_TEMPLATE_ID: ResumeTemplateId = "classic";

export interface IResume extends Document {
  userId: Types.ObjectId;
  jobId?: Types.ObjectId; // Optional - if null, it's a profile-based master resume
  isProfileResume?: boolean; // Flag to indicate this is the user's master/profile resume
  version: number;
  versionLabel: string;
  templateId?: ResumeTemplateId;
  tailoredSummary: string;
  skills: Array<{
    name: string;
    category: string;
    yearsOfExperience: number;
    proficiency: string;
    isHighlighted: boolean;
  }>;
  experience: Array<{
    _id?: Types.ObjectId;
    company: string;
    role: string;
    startDate: string;
    endDate: string | null;
    location: string;
    isCurrentRole: boolean;
    bullets: Array<{ id: string; text: string; tags: string[] }>;
  }>;
  projects: Array<{
    name: string;
    description: string;
    techStack: string[];
    tags: string[];
    highlights: string[];
  }>;
  sectionOrder: string[];
  atsScore: IATSScore;
  pdfUrl?: string;
  /** DOCX path (#17): master/tailored .docx URL when sourceFormat is docx. */
  docxUrl?: string;
  sourceFormat?: "pdf-template" | "docx";
  /** Google Docs export (#23): the NEW Doc copy created from this version's DOCX. Set server-side only. */
  googleDocId?: string;
  googleDocUrl?: string;
  googleExportedAt?: Date;
  status: "draft" | "generated" | "downloaded" | "used";
  createdAt: Date;
  updatedAt: Date;
}

const parsabilitySchema = new Schema<IParsabilityResult>(
  {
    verified: { type: Boolean, default: false },
    checkedAt: { type: Date },
    sectionsFound: [String],
    sectionsMissing: [String],
    skillsFound: { type: Number, default: 0 },
    skillsTotal: { type: Number, default: 0 },
    issues: [String],
  },
  { _id: false },
);

const atsSchema = new Schema<IATSScore>(
  {
    overallScore: { type: Number, default: 0 },
    keywordMatchScore: { type: Number, default: 0 },
    semanticMatchScore: { type: Number, default: 0 },
    sectionCompletenessScore: { type: Number, default: 0 },
    formatScore: { type: Number, default: 0 },
    semanticScoreDegraded: { type: Boolean },
    engineVersion: { type: Number },
    parsability: parsabilitySchema,
    breakdown: {
      matchedSkills: [
        {
          skill: String,
          presentInResume: Boolean,
          presentInJD: Boolean,
          weight: Number,
        },
      ],
      missingSkills: [{ skill: String, required: Boolean, suggestion: String }],
      weakSkills: [
        {
          skill: String,
          userYearsExp: Number,
          requiredYearsExp: Number,
          gap: Number,
          suggestion: String,
        },
      ],
      actionItems: [String],
    },
  },
  { _id: false },
);

const resumeSchema = new Schema<IResume>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true }, // index: true removed - compound index below covers this
    jobId: { type: Schema.Types.ObjectId, ref: "Job" }, // Optional - null for profile-based resumes
    isProfileResume: { type: Boolean, default: false }, // Flag to identify master/profile resume

    // Versioning
    version: { type: Number, required: true },
    versionLabel: { type: String, required: true },
    templateId: {
      type: String,
      enum: [...RESUME_TEMPLATE_IDS],
      default: DEFAULT_RESUME_TEMPLATE_ID,
    },

    // Tailored content (snapshots from master profile)
    tailoredSummary: { type: String, default: "" },
    skills: [
      {
        name: String,
        category: String,
        yearsOfExperience: Number,
        proficiency: String,
        isHighlighted: Boolean,
      },
    ],
    experience: [
      new Schema(
        {
          company: String,
          role: String,
          startDate: String,
          endDate: String,
          location: String,
          isCurrentRole: Boolean,
          bullets: [{ id: String, text: String, tags: [String] }],
        },
        { _id: true },
      ),
    ],
    projects: [
      {
        name: String,
        description: String,
        techStack: [String],
        tags: [String],
        highlights: [String],
      },
    ],

    // Layout
    sectionOrder: {
      type: [String],
      default: ["skills", "experience", "projects", "education"],
    },

    // ATS Analysis
    atsScore: atsSchema,

    // File
    pdfUrl: String,
    docxUrl: { type: String },
    googleDocId: { type: String },
    googleDocUrl: { type: String },
    googleExportedAt: { type: Date },
    sourceFormat: {
      type: String,
      enum: ["pdf-template", "docx"],
      default: "pdf-template",
    },

    // Status
    status: {
      type: String,
      enum: ["draft", "generated", "downloaded", "used"],
      default: "draft",
    },
  },
  {
    timestamps: true,
  },
);

// Indexes for querying resumes
resumeSchema.index({ userId: 1, jobId: 1 }); // For job-specific resumes
resumeSchema.index({ userId: 1, isProfileResume: 1 }); // For profile-based resumes
// AUD-38: per-user resume lists sorted newest-first (analytics
// resume-performance, recent-resumes). Plain non-unique index: safe
// to build on a live collection.
resumeSchema.index({ userId: 1, createdAt: -1 }, { name: "userId_createdAt" });
// Atomic guard for the M9 resume-version race: two parallel generates must
// never share a version number. Partial so profile resumes (no jobId) are
// unaffected — only job-specific versions collide here.
resumeSchema.index(
  { userId: 1, jobId: 1, version: 1 },
  { unique: true, partialFilterExpression: { jobId: { $exists: true } } },
);

// AUD-32: atomic guard for the profile-resume singleton. createProfileResume
// (POST /resumes) is check-then-create (findOne, then create), so two
// parallel calls could both miss the pre-check and persist two master
// resumes. This partial unique index makes the database the arbiter; the
// controller catches E11000 and re-reads the winner, mapping it to the
// same 409 PROFILE_RESUME_EXISTS the pre-check returns.
// Scope: the filter matches how the singleton is identified there
// (findOne({ userId, isProfileResume: true }) for the structured master
// created by POST /resumes). Those rows always carry the schema-default
// sourceFormat "pdf-template", so the filter is
// { isProfileResume: true, sourceFormat: { $in: ["pdf-template"] } }
// ($ne is not supported in partial-index expressions). Legacy rows with
// no sourceFormat sit outside this index. DOCX
// masters (sourceFormat: "docx") are exempt by design: upload-docx and
// Google import intentionally append versioned profile resumes (the
// latest by createdAt wins in DOCX tailoring), so a blanket
// { isProfileResume: true } guard would break master re-upload.
// MIGRATION RISK: if production already holds duplicate pdf-template
// profile resumes for a user (exactly the race this fixes), index
// creation FAILS
// at deploy time. Dedupe first (keep one per user, unset isProfileResume
// on the rest and repoint any references) before shipping this index.
resumeSchema.index(
  { userId: 1 },
  {
    unique: true,
    name: "userId_profile_resume_unique",
    partialFilterExpression: {
      isProfileResume: true,
      sourceFormat: { $in: ["pdf-template"] },
    },
  },
);

export const Resume = mongoose.model<IResume>("Resume", resumeSchema);
