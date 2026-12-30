export const RESUME_TEMPLATE_IDS = [
  "classic",
  "modern",
  "minimal",
  "professional",
  "compact",
] as const;

export type ResumeTemplateId = (typeof RESUME_TEMPLATE_IDS)[number];

export const DEFAULT_RESUME_TEMPLATE_ID: ResumeTemplateId = "classic";

export interface ResumeTemplateOption {
  id: ResumeTemplateId;
  label: string;
  description: string;
}

export const RESUME_TEMPLATE_OPTIONS: readonly ResumeTemplateOption[] = [
  {
    id: "classic",
    label: "Classic",
    description: "Clean blue accents, skill pills",
  },
  {
    id: "modern",
    label: "Modern",
    description: "Violet accent band, bold chips",
  },
  {
    id: "minimal",
    label: "Minimal",
    description: "Black and white, generous whitespace",
  },
  {
    id: "professional",
    label: "Professional",
    description: "Serif, conservative navy rules",
  },
  {
    id: "compact",
    label: "Compact",
    description: "Dense teal layout, fits more per page",
  },
];

export function normalizeResumeTemplateId(value: unknown): ResumeTemplateId {
  return typeof value === "string" &&
    (RESUME_TEMPLATE_IDS as readonly string[]).includes(value)
    ? (value as ResumeTemplateId)
    : DEFAULT_RESUME_TEMPLATE_ID;
}
