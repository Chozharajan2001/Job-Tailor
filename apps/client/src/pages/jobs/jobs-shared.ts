// Shared by JobsPage and the components extracted from it (Part A of the
// 2026-10-05 split). Shapes are copied verbatim from the page; do not widen
// them here — that is a shared-types decision, not a refactor.

export interface IParsedJD {
  summary: string;
  seniorityLevel: string;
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
  tone: string;
}

export interface IJob {
  _id: string;
  companyName: string;
  jobTitle: string;
  location: string;
  workType: string;
  employmentType: string;
  jdRawText: string;
  parsedJD: IParsedJD | null;
  status: string;
  savedAt: string;
  attachedResumeId?: string;
}

export interface IResume {
  _id: string;
  versionLabel: string;
  atsScore?: { overallScore: number };
  pdfUrl?: string;
}

export function statusColor(status: string): string {
  const map: Record<string, string> = {
    saved: "bg-gray-100 text-gray-700",
    applied: "bg-blue-50 text-blue-700",
    screening: "bg-yellow-50 text-yellow-700",
    interview: "bg-purple-50 text-purple-700",
    offer: "bg-green-50 text-green-700",
    rejected: "bg-red-50 text-red-700",
  };
  return map[status] || "bg-gray-100 text-gray-700";
}

export function focusColor(key: string): string {
  const colors: Record<string, string> = {
    frontend: "#3b82f6",
    backend: "#22c55e",
    devops: "#f97316",
    ai: "#a855f7",
    mobile: "#ec4899",
  };
  return colors[key] || "#94a3b8";
}
