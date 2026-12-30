/**
 * Tailoring review pure logic (#18): master-vs-tailored diff, the
 * accept/dismiss resolver, and truth-bounded fix suggestions.
 *
 * Tailoring only reorders/selects profile content plus rewrites the
 * summary (see tailor-ranking + resume-tailor.service), so every
 * tailored line has a master counterpart and review state is a pure
 * function over (profile, resume, decisions). Dismissing every edit
 * reproduces the master sections exactly - the golden property the
 * tests pin.
 */

export interface ReviewSkill {
  name: string;
  category?: string;
  [key: string]: unknown;
}

export interface ReviewBullet {
  id: string;
  text: string;
  tags?: string[];
  [key: string]: unknown;
}

export interface ReviewExperience {
  role?: string;
  company?: string;
  bullets?: ReviewBullet[];
  [key: string]: unknown;
}

export interface ReviewProject {
  name: string;
  [key: string]: unknown;
}

export interface ReviewProfile {
  summary?: string;
  skills?: ReviewSkill[];
  experience?: ReviewExperience[];
  projects?: ReviewProject[];
}

export interface ReviewResume {
  tailoredSummary?: string;
  skills?: ReviewSkill[];
  experience?: ReviewExperience[];
  projects?: ReviewProject[];
}

export interface ReviewSections {
  summary: string;
  skills: ReviewSkill[];
  experience: ReviewExperience[];
  projects: ReviewProject[];
}

export type ReviewLineKind = "reworded" | "moved" | "removed" | "unchanged";

export interface ReviewLine {
  id: string;
  section: "summary" | "skills" | "experience" | "projects";
  kind: ReviewLineKind;
  label: string;
  roleIndex?: number;
}

export interface ReviewDiff {
  summary: ReviewLine;
  skills: ReviewLine[];
  experience: ReviewLine[];
  projects: ReviewProjectLine[];
}

export interface ReviewProjectLine extends ReviewLine {
  projectName?: string;
}

export const SUMMARY_LINE_ID = "summary";

export function skillLineId(skill: ReviewSkill): string {
  return `skill:${skill.category ?? ""}:${skill.name}`;
}

export function bulletLineId(roleIndex: number, bulletId: string): string {
  return `bullet:${roleIndex}:${bulletId}`;
}

export function projectLineId(name: string): string {
  return `project:${name}`;
}

function skillKey(skill: ReviewSkill): string {
  return `${skill.category ?? ""}:${skill.name}`;
}

/**
 * Build the per-line diff between master profile and tailored resume.
 * Lines exist for every tailored item plus master items the tailor
 * dropped (removed), so dismissing a removal can restore it.
 */
export function buildReviewDiff(
  profile: ReviewProfile,
  resume: ReviewResume,
): ReviewDiff {
  const masterSummary = profile.summary ?? "";
  const tailoredSummary = resume.tailoredSummary ?? "";
  const summary: ReviewLine = {
    id: SUMMARY_LINE_ID,
    section: "summary",
    kind: masterSummary === tailoredSummary ? "unchanged" : "reworded",
    label:
      masterSummary === tailoredSummary
        ? "Summary unchanged"
        : "Summary rewritten",
  };

  const masterSkills = profile.skills ?? [];
  const tailoredSkills = resume.skills ?? [];
  const skills: ReviewLine[] = tailoredSkills.map((skill, idx) => {
    const masterIdx = masterSkills.findIndex(
      (s) => skillKey(s) === skillKey(skill),
    );
    return {
      id: skillLineId(skill),
      section: "skills",
      kind: masterIdx === -1 || masterIdx === idx ? "unchanged" : "moved",
      label: skill.name,
    };
  });
  for (const skill of masterSkills) {
    if (!tailoredSkills.some((s) => skillKey(s) === skillKey(skill))) {
      skills.push({
        id: skillLineId(skill),
        section: "skills",
        kind: "removed",
        label: skill.name,
      });
    }
  }

  const masterExp = profile.experience ?? [];
  const tailoredExp = resume.experience ?? [];
  const experience: ReviewLine[] = [];
  const roleCount = Math.max(masterExp.length, tailoredExp.length);
  for (let roleIndex = 0; roleIndex < roleCount; roleIndex++) {
    const masterBullets = masterExp[roleIndex]?.bullets ?? [];
    const tailoredBullets = tailoredExp[roleIndex]?.bullets ?? [];
    tailoredBullets.forEach((bullet, idx) => {
      const masterIdx = masterBullets.findIndex((b) => b.id === bullet.id);
      experience.push({
        id: bulletLineId(roleIndex, bullet.id),
        section: "experience",
        kind: masterIdx === -1 || masterIdx === idx ? "unchanged" : "moved",
        label: bullet.text,
        roleIndex,
      });
    });
    for (const bullet of masterBullets) {
      if (!tailoredBullets.some((b) => b.id === bullet.id)) {
        experience.push({
          id: bulletLineId(roleIndex, bullet.id),
          section: "experience",
          kind: "removed",
          label: bullet.text,
          roleIndex,
        });
      }
    }
  }

  const masterProjects = profile.projects ?? [];
  const tailoredProjects = resume.projects ?? [];
  const projects: ReviewProjectLine[] = tailoredProjects.map((project, idx) => {
    const masterIdx = masterProjects.findIndex((p) => p.name === project.name);
    return {
      id: projectLineId(project.name),
      section: "projects",
      kind: masterIdx === -1 || masterIdx === idx ? "unchanged" : "moved",
      label: project.name,
      projectName: project.name,
    };
  });
  for (const project of masterProjects) {
    if (!tailoredProjects.some((p) => p.name === project.name)) {
      projects.push({
        id: projectLineId(project.name),
        section: "projects",
        kind: "removed",
        label: project.name,
        projectName: project.name,
      });
    }
  }

  return { summary, skills, experience, projects };
}

/**
 * Resolve one ordered list: start from the tailored order, restore
 * tailor-removed master items the user dismissed (at their master
 * index), then re-pin dismissed moves to their master index.
 * Processing in master order makes dismiss-all converge to the exact
 * master order (settled-prefix argument).
 */
function resolveOrder<T>(
  master: T[],
  tailored: T[],
  keyOf: (item: T) => string,
  lineIdOf: (item: T) => string,
  decisions: Record<string, boolean>,
): T[] {
  const dismissed = (item: T) => decisions[lineIdOf(item)] === false;
  const tailoredKeys = new Set(tailored.map(keyOf));
  let result = [...tailored];

  const insertAtMasterIndex = (item: T, masterIdx: number) => {
    const at = Math.min(masterIdx, result.length);
    result = [...result.slice(0, at), item, ...result.slice(at)];
  };

  master.forEach((item, masterIdx) => {
    if (!tailoredKeys.has(keyOf(item)) && dismissed(item)) {
      insertAtMasterIndex(item, masterIdx);
    }
  });

  master.forEach((item, masterIdx) => {
    if (!dismissed(item)) return;
    const currentIdx = result.findIndex((x) => keyOf(x) === keyOf(item));
    if (currentIdx === -1) return;
    result.splice(currentIdx, 1);
    insertAtMasterIndex(item, masterIdx);
  });

  return result;
}

/**
 * Apply accept/dismiss decisions to produce the sections to save.
 * decisions[id] === false means dismissed (revert that line to
 * master); anything else (true/absent) accepts the tailored state.
 */
export function applyReviewDecisions(
  profile: ReviewProfile,
  resume: ReviewResume,
  decisions: Record<string, boolean>,
): ReviewSections {
  const summary =
    decisions[SUMMARY_LINE_ID] === false
      ? (profile.summary ?? "")
      : (resume.tailoredSummary ?? "");

  const skills = resolveOrder(
    profile.skills ?? [],
    resume.skills ?? [],
    skillKey,
    skillLineId,
    decisions,
  );

  const masterExp = profile.experience ?? [];
  const tailoredExp = resume.experience ?? [];
  const experience = tailoredExp.map((exp, roleIndex) => {
    const resolved = resolveOrder(
      masterExp[roleIndex]?.bullets ?? [],
      exp.bullets ?? [],
      (b) => b.id,
      (b) => bulletLineId(roleIndex, b.id),
      decisions,
    );
    return { ...exp, bullets: resolved };
  });

  const projects = resolveOrder(
    profile.projects ?? [],
    resume.projects ?? [],
    (p) => p.name,
    (p) => projectLineId(p.name),
    decisions,
  );

  return { summary, skills, experience, projects };
}

// -- One-click fixes (deterministic, truth-bounded) ---------------------

export interface MissingSkillInput {
  skill: string;
  required: boolean;
}

export interface WeakSkillInput {
  skill: string;
}

export type FixSuggestion =
  | {
      skill: string;
      required: boolean;
      kind: "emphasize-skill";
      skillName: string;
      label: string;
    }
  | {
      skill: string;
      required: boolean;
      kind: "emphasize-bullet";
      roleIndex: number;
      bulletId: string;
      label: string;
    }
  | { skill: string; required: boolean; kind: "no-evidence"; label: string };

const SYNONYM_GROUPS: string[][] = [
  ["react", "reactjs", "react.js"],
  ["node", "nodejs", "node.js"],
  ["typescript", "ts"],
  ["javascript", "js"],
  ["devops", "sre", "site reliability"],
];

function normalizeTerm(term: string): string {
  return term.trim().toLowerCase();
}

function termsMatch(a: string, b: string): boolean {
  const na = normalizeTerm(a);
  const nb = normalizeTerm(b);
  if (na === nb) return true;
  return SYNONYM_GROUPS.some((g) => g.includes(na) && g.includes(nb));
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function textMentions(text: string, term: string): boolean {
  const variants = new Set<string>([normalizeTerm(term)]);
  for (const group of SYNONYM_GROUPS) {
    if (group.includes(normalizeTerm(term))) {
      for (const v of group) variants.add(v);
    }
  }
  for (const variant of variants) {
    if (
      new RegExp(`(?<![\\w])${escapeRegExp(variant)}(?![\\w])`, "i").test(text)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Suggest emphasis fixes from profile evidence only. A missing skill
 * with a synonym already in the profile (or evidenced by a bullet)
 * gets a move-to-front action; without evidence there is no fix to
 * offer - wording is never invented.
 */
export function suggestFixes(
  input: {
    missingSkills?: MissingSkillInput[];
    weakSkills?: WeakSkillInput[];
  },
  profile: ReviewProfile,
): FixSuggestion[] {
  const targets: MissingSkillInput[] = [
    ...(input.missingSkills ?? []).map((m) => ({
      skill: m.skill,
      required: m.required,
    })),
    ...(input.weakSkills ?? []).map((w) => ({
      skill: w.skill,
      required: false,
    })),
  ];

  const seen = new Set<string>();
  const suggestions: FixSuggestion[] = [];
  for (const target of targets) {
    const dedupKey = normalizeTerm(target.skill);
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    const skillHit = (profile.skills ?? []).find((s) =>
      termsMatch(s.name, target.skill),
    );
    if (skillHit) {
      suggestions.push({
        skill: target.skill,
        required: target.required,
        kind: "emphasize-skill",
        skillName: skillHit.name,
        label: `Move "${skillHit.name}" to the top of your skills`,
      });
      continue;
    }

    let bulletHit: { roleIndex: number; bulletId: string } | undefined;
    (profile.experience ?? []).forEach((exp, roleIndex) => {
      if (bulletHit) return;
      for (const bullet of exp.bullets ?? []) {
        if (textMentions(bullet.text, target.skill)) {
          bulletHit = { roleIndex, bulletId: bullet.id };
          return;
        }
      }
    });
    if (bulletHit) {
      suggestions.push({
        skill: target.skill,
        required: target.required,
        kind: "emphasize-bullet",
        ...bulletHit,
        label: `Move your matching experience bullet to the top of its role`,
      });
      continue;
    }

    suggestions.push({
      skill: target.skill,
      required: target.required,
      kind: "no-evidence",
      label: `No matching evidence for "${target.skill}" in your profile`,
    });
  }
  return suggestions;
}

/** Apply one emphasis fix to a working copy (returns a new object). */
export function applyFix(
  sections: ReviewSections,
  fix: FixSuggestion,
): ReviewSections {
  if (fix.kind === "emphasize-skill") {
    const idx = sections.skills.findIndex((s) => s.name === fix.skillName);
    if (idx <= 0) return sections;
    const skills = [...sections.skills];
    const [item] = skills.splice(idx, 1);
    if (!item) return sections;
    return { ...sections, skills: [item, ...skills] };
  }
  if (fix.kind === "emphasize-bullet") {
    const exp = sections.experience[fix.roleIndex];
    if (!exp?.bullets) return sections;
    const idx = exp.bullets.findIndex((b) => b.id === fix.bulletId);
    if (idx <= 0) return sections;
    const bullets = [...exp.bullets];
    const [item] = bullets.splice(idx, 1);
    if (!item) return sections;
    const experience = sections.experience.map((e, i) =>
      i === fix.roleIndex ? { ...e, bullets: [item, ...bullets] } : e,
    );
    return { ...sections, experience };
  }
  return sections;
}
