import { Job, type IJob } from "../models/Job.model.js";
import {
  ReferralContact,
  type IReferralContact,
} from "../models/ReferralContact.model.js";
import { ReferralOutreach } from "../models/ReferralOutreach.model.js";

/**
 * Referral finder (#15 JobPilot): ranks the user's contact pool for a
 * job from deterministic signals only - same company (exact/near),
 * title overlap with the posting, skill-keyword overlap with the
 * parsed JD, and prior positive replies. Every point is explained in
 * `reasons`; contacts scoring 0 are excluded from results.
 */
export class JobNotFoundForReferralError extends Error {
  readonly code = "JOB_NOT_FOUND";
  constructor() {
    super("Job not found.");
    this.name = "JobNotFoundForReferralError";
  }
}

export interface ReferralMatch {
  contact: IReferralContact;
  score: number;
  reasons: string[];
}

function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenSet(s: string): Set<string> {
  return new Set(normalizeText(s).split(" ").filter(Boolean));
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter += 1;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

export interface ReferralJobLike {
  companyName: string;
  jobTitle: string;
  requiredSkills?: string[];
}

export function scoreContact(
  contact: Pick<IReferralContact, "company" | "title">,
  job: ReferralJobLike,
  hasPositiveHistory: boolean,
): { score: number; reasons: string[] } {
  let score = 0;
  const reasons: string[] = [];

  if (contact.company && job.companyName) {
    if (normalizeText(contact.company) === normalizeText(job.companyName)) {
      score += 50;
      reasons.push(`Works at ${job.companyName}`);
    } else {
      const overlap = jaccard(
        tokenSet(contact.company),
        tokenSet(job.companyName),
      );
      if (overlap > 0) {
        const pts = Math.round(25 * overlap);
        score += pts;
        reasons.push(`Company resembles ${job.companyName} (+${pts})`);
      }
    }
  }

  if (contact.title && job.jobTitle) {
    const overlap = jaccard(tokenSet(contact.title), tokenSet(job.jobTitle));
    if (overlap > 0) {
      const pts = Math.round(30 * overlap);
      score += pts;
      reasons.push(`Title matches the posting (+${pts})`);
    }
  }

  const haystack = normalizeText(
    `${contact.title ?? ""} ${contact.company ?? ""}`,
  );
  const skillHits = (job.requiredSkills ?? []).filter((skill) =>
    haystack.includes(normalizeText(skill)),
  );
  if (skillHits.length > 0) {
    const pts = Math.min(15, skillHits.length * 5);
    score += pts;
    reasons.push(`Mentions ${skillHits.slice(0, 3).join(", ")} (+${pts})`);
  }

  if (hasPositiveHistory) {
    score += 10;
    reasons.push("Replied positively to a past outreach (+10)");
  }

  return { score, reasons };
}

export async function findReferralsForJob(
  userId: string,
  jobId: string,
): Promise<ReferralMatch[]> {
  const job = (await Job.findOne({ _id: jobId, userId })
    .lean()
    .exec()) as unknown as IJob | null;
  if (!job) throw new JobNotFoundForReferralError();

  const contacts = (await ReferralContact.find({ userId })
    .lean()
    .exec()) as unknown as IReferralContact[];
  const positiveContactIds = new Set(
    (
      await ReferralOutreach.find({
        userId,
        status: "replied_positive",
      })
        .select("contactId")
        .lean()
        .exec()
    ).map((o) => String(o.contactId)),
  );

  const jobLike: ReferralJobLike = {
    companyName: job.companyName,
    jobTitle: job.jobTitle,
    requiredSkills: job.parsedJD?.requiredSkills ?? [],
  };

  return contacts
    .map((contact) => {
      const { score, reasons } = scoreContact(
        contact,
        jobLike,
        positiveContactIds.has(String(contact._id)),
      );
      return { contact, score, reasons };
    })
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score);
}
