/**
 * Deterministic JD-relevance ranking for tailoring (#8).
 *
 * Replaces the old single-key heuristics (skills ordered only by the
 * manual highlight flag; bullets floated only by one primary focus tag)
 * with graded, synonym-aware scoring over the parsed JD - the same
 * match semantics as the ATS keyword phase (exact > synonym >
 * token-subset), applied pairwise per profile skill / per bullet.
 * No LLM calls: ranking is pure, synchronous, and golden-testable.
 * Inputs are never mutated (all sorting happens on copies).
 */
import type { IParsedJD } from "../models/Job.model.js";
import type { IProfile } from "../models/Profile.model.js";
import { buildKeywordMatcher } from "../utils/skill-matcher.js";

type SkillCreditGrade = 1.0 | 0.9 | 0.75 | 0;

function gradedSkillMatch(
  profileSkillName: string,
  jdTerm: string,
): SkillCreditGrade {
  const name = profileSkillName.toLowerCase().trim();
  const term = jdTerm.toLowerCase().trim();
  if (!name || !term) return 0;
  if (name === term) return 1.0;
  if (
    buildKeywordMatcher(term).test(profileSkillName) ||
    buildKeywordMatcher(profileSkillName).test(jdTerm)
  ) {
    return 0.9;
  }
  const termTokens = term.split(/\s+/).filter((t) => t.length > 2);
  const nameTokens = new Set(name.split(/\s+/).filter((t) => t.length > 1));
  if (termTokens.length >= 2 && termTokens.every((t) => nameTokens.has(t))) {
    return 0.75;
  }
  return 0;
}

const SENIORITY_MIN_YEARS: Record<string, number> = {
  entry: 0,
  mid: 2,
  senior: 4,
  staff: 7,
  principal: 9,
};

const PROFICIENCY_BONUS: Record<string, number> = {
  expert: 6,
  advanced: 4,
  intermediate: 2,
  beginner: 0,
};

export function scoreSkillForJD(
  skill: IProfile["skills"][number],
  jd: IParsedJD,
): number {
  let best = 0;
  for (const term of jd.requiredSkills || []) {
    best = Math.max(best, gradedSkillMatch(skill.name, term) * 100);
  }
  for (const term of jd.preferredSkills || []) {
    best = Math.max(best, gradedSkillMatch(skill.name, term) * 60);
  }

  const focusWeights = jd.focusWeights || ({} as IParsedJD["focusWeights"]);
  const categoryWeight =
    (focusWeights as Record<string, number>)[skill.category] ?? 0;
  const categoryBonus = Math.min(20, categoryWeight * 0.2);

  const minYears = SENIORITY_MIN_YEARS[jd.seniorityLevel] ?? 0;
  const seniorityBonus = (skill.yearsOfExperience ?? 0) >= minYears ? 8 : 0;
  const proficiencyBonus = PROFICIENCY_BONUS[skill.proficiency] ?? 0;
  const highlightBonus = skill.isHighlighted ? 5 : 0;

  return (
    best + categoryBonus + seniorityBonus + proficiencyBonus + highlightBonus
  );
}

/** Rank profile skills for a JD (returned copy; input order preserved on ties). */
export function rankSkillsForJD(
  skills: readonly IProfile["skills"][number][],
  jd: IParsedJD,
): IProfile["skills"] {
  return skills
    .map((skill, index) => ({
      skill,
      index,
      score: scoreSkillForJD(skill, jd),
    }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.skill);
}

function tokenizeWords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^\w\s+#.-]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 4),
  );
}

export function scoreBulletForJD(
  bullet: IProfile["experience"][number]["bullets"][number],
  jd: IParsedJD,
  corpusTokens?: ReadonlySet<string>,
): number {
  const text = bullet.text || "";
  let score = 0;
  for (const term of jd.requiredSkills || []) {
    if (buildKeywordMatcher(term).test(text)) score += 12;
  }
  for (const term of jd.preferredSkills || []) {
    if (buildKeywordMatcher(term).test(text)) score += 6;
  }

  const tags = bullet.tags || [];
  const weights = (jd.focusWeights || {}) as Record<string, number>;
  for (const [area, weight] of Object.entries(weights)) {
    if (tags.includes(area as never)) score += weight / 10;
  }

  if (corpusTokens) {
    let overlap = 0;
    for (const token of tokenizeWords(text)) {
      if (corpusTokens.has(token)) overlap += 1;
    }
    score += Math.min(15, overlap);
  }
  return score;
}

/**
 * Rank + select bullets per role by JD fit. Returns new experience objects
 * with copied, reordered bullet arrays - the input is never mutated.
 */
export function rankBulletsForJD(
  experiences: readonly IProfile["experience"][number][],
  jd: IParsedJD,
  maxBullets: number,
): IProfile["experience"] {
  const corpus = tokenizeWords(
    [
      jd.summary || "",
      ...(jd.requiredSkills || []),
      ...(jd.preferredSkills || []),
      ...(jd.responsibilities || []),
      ...(jd.qualifications || []),
    ].join(" "),
  );
  return experiences.map((exp) => ({
    ...exp,
    bullets: exp.bullets
      .map((bullet, index) => ({
        bullet,
        index,
        score: scoreBulletForJD(bullet, jd, corpus),
      }))
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .slice(0, maxBullets)
      .map((entry) => entry.bullet),
  }));
}
