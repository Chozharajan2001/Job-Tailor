/**
 * Semantic field mapping for copilot autofill (#14 v3 core).
 * Pure functions only (no DOM): labels/names/autocomplete attributes
 * are classified into profile field kinds. Sensitive denylist-class
 * fields and no-data fields (phone/location - the profile stores
 * neither) classify explicitly so the filler can skip + flag them
 * instead of guessing. Golden tests pin the label variants.
 */
export type FieldKind =
  | "fullName"
  | "firstName"
  | "lastName"
  | "email"
  | "phone"
  | "location"
  | "linkedin"
  | "github"
  | "portfolio"
  | "website"
  | "currentRole"
  | "currentCompany"
  | "headline"
  | "dateOfBirth"
  | "skills"
  | "summary"
  | "sensitive"
  | "unknown";

export interface FieldDescriptor {
  label: string;
  name: string;
  id: string;
  type: string;
  autocomplete: string;
  tag: "input" | "textarea" | "select";
}

export interface AutofillProfileLike {
  firstName?: string | null;
  lastName?: string | null;
  fullName?: string | null;
  email?: string | null;
  phone?: string | null;
  location?: string | null;
  headline?: string | null;
  dateOfBirth?: string | null;
  linkedinUrl?: string | null;
  githubUrl?: string | null;
  portfolioUrl?: string | null;
  websiteUrl?: string | null;
  summary?: string | null;
  skills?: string[] | null;
  currentRole?: string | null;
  currentCompany?: string | null;
}

// NOTE: date of birth is deliberately NOT sensitive here (owner
// decision 2026-12-30): DOB fields are fillable + learnable. Every
// other class below stays hard-blocked from filling and learning.
const SENSITIVE_PATTERN =
  /\b(ssn|social security|national id|government id|passport|bank account|account number|routing number|sort code|iban|salary|compensation|ctc|password|passcode|cvv|card number|credit card)\b/;

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function classifyField(field: FieldDescriptor): FieldKind {
  const autocomplete = field.autocomplete.trim().toLowerCase();
  if (autocomplete === "given-name") return "firstName";
  if (autocomplete === "family-name") return "lastName";
  if (autocomplete === "name") return "fullName";
  if (autocomplete === "email") return "email";
  if (autocomplete === "tel") return "phone";
  if (autocomplete === "url") return "website";

  const hay = normalize(
    `${field.label} ${field.name} ${field.id} ${field.autocomplete}`,
  );

  if (/\b(date of birth|birth date|birthdate|dob|dateofbirth)\b/.test(hay))
    return "dateOfBirth";
  if (SENSITIVE_PATTERN.test(hay)) return "sensitive";
  if (/\b(phone|mobile|telephone|contact number|cell)\b/.test(hay))
    return "phone";
  // Email before location: "email address" contains "address".
  if (/e-?mail/.test(hay)) return "email";
  if (/\b(location|city|address|based|resid)/.test(hay)) return "location";
  if (hay.includes("linkedin")) return "linkedin";
  if (hay.includes("github")) return "github";
  if (/(portfolio|personal site|blog)/.test(hay)) return "portfolio";
  if (/\bwebsite\b/.test(hay)) return "website";
  if (/(first name|given name|fname)/.test(hay)) return "firstName";
  if (/(last name|family name|surname|lname)/.test(hay)) return "lastName";
  if (
    /(current (job )?title|current role|your title|job title|designation)/.test(
      hay,
    )
  )
    return "currentRole";
  if (
    /(current (company|employer)|company name|employer|organization)/.test(hay)
  )
    return "currentCompany";
  if (/\bskills?\b|tech stack/.test(hay)) return "skills";
  if (/(full name|your name|^name$| name )/.test(` ${hay} `)) return "fullName";
  if (/\bsummary\b|cover|why us|about yourself/.test(hay)) return "summary";
  return "unknown";
}

/** Profile value for a kind, or null when there is nothing truthful to fill. */
export function valueForKind(
  kind: FieldKind,
  profile: AutofillProfileLike,
): string | null {
  switch (kind) {
    case "firstName":
      return profile.firstName || null;
    case "lastName":
      return profile.lastName || null;
    case "fullName":
      return (
        profile.fullName ||
        [profile.firstName, profile.lastName].filter(Boolean).join(" ") ||
        null
      );
    case "email":
      return profile.email || null;
    case "linkedin":
      return profile.linkedinUrl || null;
    case "github":
      return profile.githubUrl || null;
    case "portfolio":
      return profile.portfolioUrl || profile.websiteUrl || null;
    case "website":
      return profile.websiteUrl || profile.portfolioUrl || null;
    case "currentRole":
      return profile.currentRole || null;
    case "currentCompany":
      return profile.currentCompany || null;
    case "headline":
      return profile.headline || null;
    case "dateOfBirth":
      return profile.dateOfBirth || null;
    case "skills":
      return profile.skills && profile.skills.length > 0
        ? profile.skills.join(", ")
        : null;
    case "summary":
      return profile.summary || null;
    default:
      // phone/location: no stored data - never invented.
      // sensitive/unknown: never profile-filled.
      return null;
  }
}

export interface FillPlanEntry {
  index: number;
  kind: FieldKind;
  value: string;
}

/** Build the deterministic profile-fill plan for a page's fields. */
export function buildFillPlan(
  fields: FieldDescriptor[],
  profile: AutofillProfileLike,
): FillPlanEntry[] {
  const plan: FillPlanEntry[] = [];
  fields.forEach((field, index) => {
    const kind = classifyField(field);
    const value = valueForKind(kind, profile);
    if (value) plan.push({ index, kind, value });
  });
  return plan;
}

/** Kinds that must never be filled from the profile, whatever it contains. */
export function isNeverFillKind(kind: FieldKind): boolean {
  return kind === "sensitive" || kind === "phone" || kind === "location";
}
