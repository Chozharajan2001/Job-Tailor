// ============================================================
// JobTailor — Shared TypeScript Types (Client ↔ Server)
// ============================================================

// ─── Common Types ────────────────────────────────────────────
export type ID = string;

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: ApiError;
}

export interface ApiError {
  code: string;
  message: string;
  details?: Array<{ field: string; message: string }>;
}

export interface PaginationParams {
  page: number;
  limit: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: {
    total: number;
    page: number;
    pages: number;
    limit: number;
  };
}

// ─── Auth Types ──────────────────────────────────────────────
export interface IUser {
  _id: ID;
  email: string;
  firstName: string;
  lastName: string;
  isActive: boolean;
  lastLoginAt?: Date;
  emailDigest?: IEmailDigestPreferences;
  createdAt: Date;
  updatedAt: Date;
}

export type EmailDigestFrequency = "daily" | "weekly" | "off";

export interface IEmailDigestPreferences {
  enabled: boolean;
  frequency: EmailDigestFrequency;
  lastSent?: Date;
}

export interface IAuthTokens {
  user: Omit<IUser, "passwordHash">;
  accessToken: string;
  refreshToken: string;
}

// ─── Profile / Skill Types ───────────────────────────────────
type SkillCategory =
  | "frontend"
  | "backend"
  | "devops"
  | "ai"
  | "mobile"
  | "database"
  | "other";
type SkillProficiency = "beginner" | "intermediate" | "advanced" | "expert";
type ExperienceTag =
  | "frontend"
  | "backend"
  | "devops"
  | "ai"
  | "testing"
  | "leadership";

export interface ISkill {
  _id?: ID;
  name: string;
  category: SkillCategory;
  yearsOfExperience: number;
  proficiency: SkillProficiency;
  isHighlighted: boolean;
}

export interface IBullet {
  id: string;
  text: string;
  tags: ExperienceTag[];
  usedInResumes: number;
}

export interface IExperience {
  _id?: ID;
  company: string;
  role: string;
  startDate: string;
  endDate: string | null;
  location: string;
  isCurrentRole: boolean;
  description: string;
  bullets: IBullet[];
}

export interface IProject {
  _id?: ID;
  name: string;
  description: string;
  techStack: string[];
  tags: ExperienceTag[];
  link?: string;
  github?: string;
  startDate: string;
  endDate?: string;
  highlights: string[];
}

export interface IEducation {
  _id?: ID;
  institution: string;
  degree: string;
  field: string;
  startYear: number;
  endYear?: number;
  gpa?: string;
}

export interface ICertification {
  _id?: ID;
  name: string;
  issuer: string;
  date: string;
  credentialUrl?: string;
}

export interface IProfileLinks {
  github?: string;
  linkedin?: string;
  portfolio?: string;
  website?: string;
}

export interface IProfile {
  _id: ID;
  userId: ID;
  summary: string;
  skills: ISkill[];
  experience: IExperience[];
  projects: IProject[];
  education: IEducation[];
  certifications: ICertification[];
  links: IProfileLinks;
  dateOfBirth?: string;
  createdAt: Date;
  updatedAt: Date;
}

// ─── Job / JD Types ──────────────────────────────────────────
type WorkType = "remote" | "hybrid" | "onsite";
export type EmploymentType =
  | "full-time"
  | "part-time"
  | "contract"
  | "internship";
type SeniorityLevel = "entry" | "mid" | "senior" | "staff" | "principal";
type JDTone = "formal" | "casual" | "technical" | "corporate";
type ApplicationStatus =
  | "saved"
  | "applied"
  | "screening"
  | "interview"
  | "offer"
  | "rejected"
  | "withdrawn";

export interface IFocusWeights {
  frontend: number;
  backend: number;
  devops: number;
  ai: number;
  mobile: number;
}

export interface IParsedJD {
  summary: string;
  seniorityLevel: SeniorityLevel;
  focusWeights: IFocusWeights;
  requiredSkills: string[];
  preferredSkills: string[];
  responsibilities: string[];
  qualifications: string[];
  niceToHaves: string[];
  tone: JDTone;
}

export interface IJob {
  _id: ID;
  userId: ID;
  companyName: string;
  jobTitle: string;
  jobLink?: string;
  location: string;
  workType: WorkType;
  employmentType: EmploymentType;
  salaryRange?: { min: number; max: number; currency: string };
  postedDate?: Date;
  jdRawText: string;
  parsedJD: IParsedJD | null;
  attachedResumeId?: ID;
  status: ApplicationStatus;
  notes: INote[];
  appliedDate?: Date;
  savedAt: Date;
  updatedAt: Date;
}

// ─── Resume Types ───────────────────────────────────────────
type ResumeStatus = "draft" | "generated" | "downloaded" | "used";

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
  verified: boolean;
  checkedAt?: Date;
  sectionsFound?: string[];
  sectionsMissing?: string[];
  skillsFound?: number;
  skillsTotal?: number;
  issues?: string[];
}

export interface IATSScore {
  overallScore: number;
  keywordMatchScore: number;
  semanticMatchScore: number;
  sectionCompletenessScore: number;
  formatScore: number;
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

export interface IResume {
  _id: ID;
  userId: ID;
  jobId?: ID;
  version: number;
  versionLabel: string;
  templateId?: ResumeTemplateId;
  tailoredSummary: string;
  skillIds: ID[];
  experienceIds: ID[];
  projectIds: ID[];
  sectionOrder: string[];
  atsScore: IATSScore;
  pdfUrl?: string;
  docxUrl?: string;
  sourceFormat?: "pdf-template" | "docx";
  status: ResumeStatus;
  createdAt: Date;
  updatedAt: Date;
}

// ─── Application Tracker Types ──────────────────────────────
export interface INote {
  id: string;
  content: string;
  createdAt: Date;
}

export interface ITimelineEvent {
  event: string;
  description: string;
  eventDate: Date;
  type:
    | "status_change"
    | "note"
    | "reminder"
    | "follow_up"
    | "interview_schedule";
}

export interface IReminder {
  message: string;
  dueDate: string; // ISO date
  isCompleted: boolean;
  completedAt?: Date;
}

export interface IApplication {
  _id: ID;
  userId: ID;
  jobId: IJob;
  resumeId?: IResume;
  status: ApplicationStatus;
  previousStatus: ApplicationStatus[];
  timelineEvents: ITimelineEvent[];
  reminders: IReminder[];
  callbackReceived: boolean;
  coverLetter?: string;
  rejectedReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

// ─── Analytics Types ─────────────────────────────────────────
export interface IDashboardOverview {
  totalApplications: number;
  thisWeekApplied: number;
  interviewRate: number;
  averageATSScore: number;
  topMatchingSkills: string[];
  commonGaps: string[];
  pipelineFunnel: Record<ApplicationStatus, number>;
  resumePerformance: Array<{
    versionLabel: string;
    usageCount: number;
    callbackRate: number;
  }>;
}

// ─── Search Engine Types ─────────────────────────────────────
export type SearchSourceType =
  | "manual_paste"
  | "public_job_page"
  | "api_connector";
export type SearchExtractionStrategy =
  | "html_metadata"
  | "json_ld"
  | "manual_input";

export interface ISourceRegistry {
  _id?: ID;
  name: string;
  sourceType: SearchSourceType;
  baseUrl: string;
  crawlFrequency: number; // in minutes
  extractionStrategy: SearchExtractionStrategy;
  robotsPolicy?: { allowCrawl: boolean; crawlDelay?: number };
  trustScore: number; // 0 to 1
  isEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type VerificationState =
  | "unverified"
  | "verified"
  | "failed"
  | "suspicious";

export interface ICanonicalJob {
  _id?: ID;
  sourceId?: ID;
  sourceName: string;
  sourceUrl?: string;
  companyName: string;
  jobTitle: string;
  location: string;
  workType: "remote" | "hybrid" | "onsite";
  employmentType?: "full-time" | "part-time" | "contract" | "internship";
  salaryRange?: { min: number; max: number; currency: string };
  postedDate?: Date;
  applyUrl?: string;
  description: string;
  structuredJD?: IParsedJD;
  rawHtmlSnapshot?: string;
  extractionConfidence: number;
  dedupeKey: string;
  firstSeenAt: Date;
  lastSeenAt: Date;
  descriptionHashChanges?: number;
  expiredAt?: Date;
  isActive: boolean;
  verificationState: VerificationState;
  verificationAttempts: number;
  lastVerifiedAt?: Date;
  verificationError?: string;
  ghostRisk?: number;
  ghostReasons?: string[];
  ghostEvaluatedAt?: Date;
  userGhostVerdict?: "real" | "ghost";
  createdAt: Date;
  updatedAt: Date;
}

export interface ISearchQueryLog {
  _id?: ID;
  userId: ID;
  query: string;
  filters: Record<string, any>;
  resultsCount: number;
  clickedJobIds: ID[];
  createdAt: Date;
}

export interface IJobInteractionLog {
  _id?: ID;
  userId: ID;
  canonicalJobId: ID;
  interactionType:
    | "click"
    | "import"
    | "flag_expired"
    | "flag_spam"
    | "dismiss";
  feedbackComment?: string;
  createdAt: Date;
}

export interface ISavedSearch {
  _id?: ID;
  userId: ID;
  name: string;
  query?: string;
  filters: { location?: string; workType?: string; companyName?: string };
  alertSubscription: { emailEnabled: boolean; inAppEnabled: boolean };
  lastRunAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface IJobIngestionInput {
  sourceType: "manual_paste" | "public_job_page" | "api_connector";
  sourceName: string;
  /** Required when sourceType is 'api_connector': the SourceRegistry _id. */
  sourceId?: string;
  sourceUrl?: string;
  applyUrl?: string;
  companyName: string;
  jobTitle: string;
  location?: string;
  workType?: "remote" | "hybrid" | "onsite";
  /** Raw provider value (e.g. Ashby "FullTime", Lever "Full-time"); the
   * ingestion pipeline normalizes it to EmploymentType or leaves it unset. */
  employmentType?: string;
  /** Numeric salary range when the source provides one (#12 residuals);
   *  text-only compensation (e.g. Ashby tier summaries) stays unset. */
  salaryRange?: { min: number; max: number; currency: string };
  description: string;
  rawHtmlSnapshot?: string;
  postedDate?: Date;
  structuredJD?: IParsedJD;
}

export interface IAlert {
  _id?: ID;
  userId: ID;
  savedSearchId?: ID;
  watchId?: ID;
  canonicalJobId: ID;
  isRead: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface IPopulatedAlert extends Omit<IAlert, "canonicalJobId"> {
  canonicalJobId: ICanonicalJob;
}

export interface IWatch {
  _id?: ID;
  userId: ID;
  type: "company" | "title";
  value: string;
  isEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}
