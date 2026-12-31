import type { QueryFilter } from "mongoose";
import {
  SavedSearch,
  type ISavedSearchDocument,
} from "../models/SavedSearch.model.js";
import { Alert } from "../models/Alert.model.js";
import { Watch, type IWatchDocument } from "../models/Watch.model.js";
import { ICanonicalJobDocument } from "../models/CanonicalJob.model.js";
import { buildKeywordMatcher, escapeRegex } from "../utils/skill-matcher.js";

/**
 * AUD-25a prefilter pattern budget. Patterns are regex alternations
 * evaluated by MongoDB per candidate row; past this size a pattern
 * costs more than it saves, so the caller omits that dimension's
 * clause entirely (allow-all) instead of approximating it.
 */
const MAX_PREFILTER_PATTERN_LENGTH = 6000;

/**
 * Matches a stored filter/watch value whose trimmed length is < 2
 * (empty, whitespace-only, or a single non-space character). Such
 * values are always passed through to the exact JS re-check: the
 * substring enumeration below only covers values of length >= 2.
 */
const SHORT_VALUE_PATTERN = "^\\s*\\S?\\s*$";

/**
 * Synonym families shared with skill-matcher (react/node/devops/
 * typescript/javascript). Used ONLY to widen the DB prefilter: when a
 * job-text run belongs to a family, every family variant becomes a
 * pattern alternative, so a saved-search term in any variant form
 * (e.g. query "reactjs" vs job text "react", or query "js" vs job
 * text "javascript") still surfaces as a candidate for the exact
 * JS re-check with buildKeywordMatcher.
 */
const SYNONYM_GROUPS: string[][] = [
  ["react", "reactjs", "react.js"],
  ["node", "node.js", "nodejs"],
  ["devops", "sre", "site reliability"],
  ["typescript", "ts"],
  ["javascript", "js"],
];
const SYNONYM_VARIANT_MAP = new Map<string, string[]>();
for (const group of SYNONYM_GROUPS) {
  for (const member of group) {
    SYNONYM_VARIANT_MAP.set(member, group);
    // Phrase members ("site reliability") also trigger the family
    // from either word appearing in the job text.
    for (const part of member.split(" ")) {
      SYNONYM_VARIANT_MAP.set(part, group);
    }
  }
}

/**
 * Build an alternation of every >= 2-char substring of `textLower`
 * (whitespace-only substrings excluded -- trimmed-empty filters are
 * covered by SHORT_VALUE_PATTERN). Returns null when the pattern
 * would exceed the budget; callers then omit the clause (allow-all).
 *
 * Why substrings: the JS semantics for company/location filters and
 * company watches are `jobText.includes(filterValue)` -- the filter
 * is a substring OF the job text, the reverse of what a token regex
 * against the stored value can express ("micro" vs company
 * "microsoft"). A matching filter equals one enumerated substring,
 * so this is a correct superset; the JS re-check below decides.
 */
function buildSubstringPattern(textLower: string): string | null {
  if (textLower.length < 2) return null;
  const substrings = new Set<string>();
  for (let start = 0; start < textLower.length - 1; start++) {
    for (let end = start + 2; end <= textLower.length; end++) {
      const sub = textLower.slice(start, end);
      if (sub.trim().length === 0) continue;
      substrings.add(sub);
    }
  }
  let pattern = "";
  for (const sub of substrings) {
    const alternative = escapeRegex(sub);
    const next = pattern ? `${pattern}|${alternative}` : alternative;
    if (next.length > MAX_PREFILTER_PATTERN_LENGTH) return null;
    pattern = next;
  }
  return pattern || null;
}

/**
 * Build the saved-search `query` prefilter pattern from the job's
 * title/company/description (already lowercased): every alphanumeric
 * run plus its synonym-family variants. For a query term of
 * length >= 2 to match under buildKeywordMatcher, the job text
 * contains the term or a family variant of it, so some run (or its
 * family) equals the term and matches the stored query field --
 * a superset of true matches. Returns null over budget (allow-all).
 * Length-1 runs are excluded from the pattern (a standalone "a" in
 * a description would otherwise match almost any query). Terms
 * whose match could depend on a length-1 run all contain a
 * non-alphanumeric/underscore character in the query itself
 * ("a-b", "full_stack", "c++"), which the caller's separate clause
 * passes through unconditionally to the JS re-check.
 */
function buildJobTextPattern(...textsLower: string[]): string | null {
  const alternatives = new Set<string>();
  for (const text of textsLower) {
    for (const match of text.matchAll(/[\p{L}\p{N}]+/gu)) {
      const run = match[0];
      if (run.length < 2) continue;
      alternatives.add(run);
      const variants = SYNONYM_VARIANT_MAP.get(run);
      if (variants) {
        for (const variant of variants) alternatives.add(variant);
      }
    }
  }
  let pattern = "";
  for (const alternative of alternatives) {
    const escaped = escapeRegex(alternative);
    const next = pattern ? `${pattern}|${escaped}` : escaped;
    if (next.length > MAX_PREFILTER_PATTERN_LENGTH) return null;
    pattern = next;
  }
  return pattern || null;
}

export class AlertDispatcherService {
  /**
   * Evaluates a newly ingested job against all users' saved searches and active watches,
   * creating Alert entries for any matches.
   */
  static async dispatchAlertsForJob(job: ICanonicalJobDocument): Promise<void> {
    try {
      const titleLower = (job.jobTitle || "").toLowerCase();
      const companyLower = (job.companyName || "").toLowerCase();
      const descLower = (job.description || "").toLowerCase();
      const locationLower = (job.location || "").toLowerCase();
      const workTypeLower = (job.workType || "").toLowerCase();

      // AUD-25a DB prefilter. Every clause is a SUPERSET filter: a
      // saved search / watch is excluded only when it provably cannot
      // match under the exact JS semantics re-checked below, so no
      // true match is dropped. Dimensions whose pattern would exceed
      // the budget are omitted (allow-all), never approximated. The
      // JS re-check remains authoritative for every candidate.
      const companySubstringPattern = buildSubstringPattern(companyLower);
      const locationSubstringPattern = buildSubstringPattern(locationLower);
      const titleSubstringPattern = buildSubstringPattern(titleLower);
      const jobTextPattern = buildJobTextPattern(
        titleLower,
        companyLower,
        descLower,
      );

      const savedSearchClauses: Array<Record<string, unknown>> = [
        {
          // workType: JS equality is exact, pushed down as-is;
          // missing/empty stored filters pass (JS decides).
          $or: [
            { "filters.workType": { $exists: false } },
            { "filters.workType": null },
            { "filters.workType": { $regex: "^\\s*$" } },
            {
              "filters.workType": {
                $regex: `^\\s*${escapeRegex(workTypeLower)}\\s*$`,
                $options: "i",
              },
            },
          ],
        },
      ];
      if (jobTextPattern) {
        savedSearchClauses.push({
          $or: [
            { query: { $exists: false } },
            { query: null },
            // No term of length >= 2: JS falls back to a whole-query
            // substring check, so these always reach the re-check.
            { query: { $not: /\S\S/ } },
            // Terms containing any non-ASCII-alphanumeric character
            // (punctuation, underscore, non-ASCII letters) are passed
            // through: their matches can depend on runs shorter than
            // the pattern's, which we deliberately do not enumerate.
            { query: { $regex: "[^A-Za-z0-9\\s]" } },
            { query: { $regex: jobTextPattern, $options: "i" } },
          ],
        });
      }
      if (locationSubstringPattern) {
        savedSearchClauses.push({
          $or: [
            { "filters.location": { $exists: false } },
            { "filters.location": null },
            { "filters.location": { $regex: SHORT_VALUE_PATTERN } },
            {
              "filters.location": {
                $regex: locationSubstringPattern,
                $options: "i",
              },
            },
          ],
        });
      }
      if (companySubstringPattern) {
        savedSearchClauses.push({
          $or: [
            { "filters.companyName": { $exists: false } },
            { "filters.companyName": null },
            { "filters.companyName": { $regex: SHORT_VALUE_PATTERN } },
            {
              "filters.companyName": {
                $regex: companySubstringPattern,
                $options: "i",
              },
            },
          ],
        });
      }
      const savedSearchFilter = {
        $and: savedSearchClauses,
      } as unknown as QueryFilter<ISavedSearchDocument>;

      // Watches: company values are substrings of the company name
      // (same enumeration as filters.companyName); a title watch
      // match implies the value occurs in the title, so the title
      // substring enumeration is likewise a superset. A branch with
      // no pattern (over budget) is unrestricted by type.
      const watchFilter = {
        isEnabled: true,
        $or: [
          companySubstringPattern
            ? {
                $and: [
                  { type: "company" },
                  {
                    $or: [
                      { value: { $regex: SHORT_VALUE_PATTERN } },
                      {
                        value: {
                          $regex: companySubstringPattern,
                          $options: "i",
                        },
                      },
                    ],
                  },
                ],
              }
            : { type: "company" },
          titleSubstringPattern
            ? {
                $and: [
                  { type: "title" },
                  {
                    $or: [
                      { value: { $regex: SHORT_VALUE_PATTERN } },
                      {
                        value: {
                          $regex: titleSubstringPattern,
                          $options: "i",
                        },
                      },
                    ],
                  },
                ],
              }
            : { type: "title" },
        ],
      } as unknown as QueryFilter<IWatchDocument>;

      const [savedSearches, activeWatches] = await Promise.all([
        SavedSearch.find(savedSearchFilter)
          .select("userId query filters")
          .lean()
          .exec(),
        Watch.find(watchFilter).select("userId type value").lean().exec(),
      ]);

      const alertsToCreate = [];
      const userJobPairs = new Set<string>(); // Keep track of User_Job alerts to avoid duplicate creations

      // Compile each distinct term / watch value once per dispatch
      // (AUD-25a). buildKeywordMatcher and the title-watch regexes
      // carry no /g flag, so a cached RegExp is stateless across
      // .test() calls and safe to reuse within this dispatch.
      const keywordMatcherCache = new Map<string, RegExp>();
      const matcherForTerm = (term: string): RegExp => {
        const cached = keywordMatcherCache.get(term);
        if (cached) return cached;
        const matcher = buildKeywordMatcher(term);
        keywordMatcherCache.set(term, matcher);
        return matcher;
      };
      const titleWatchRegexCache = new Map<string, RegExp>();

      // 1. Process Saved Searches
      for (const search of savedSearches) {
        let isMatch = true;

        // Evaluate Query (Keyword + Synonyms — shared matcher with search)
        if (search.query) {
          const queryLower = search.query.toLowerCase().trim();

          const matchesTerm = (term: string): boolean => {
            const regex = matcherForTerm(term);
            return (
              regex.test(titleLower) ||
              regex.test(companyLower) ||
              regex.test(descLower)
            );
          };

          const terms = queryLower.split(/\s+/).filter((t) => t.length >= 2);
          if (terms.length > 0) {
            const queryMatches = terms.some((t) => matchesTerm(t));
            if (!queryMatches) {
              isMatch = false;
            }
          } else {
            if (
              !titleLower.includes(queryLower) &&
              !companyLower.includes(queryLower) &&
              !descLower.includes(queryLower)
            ) {
              isMatch = false;
            }
          }
        }

        // Evaluate Location Filter
        if (isMatch && search.filters?.location) {
          const locFilter = search.filters.location.toLowerCase().trim();
          if (!locationLower.includes(locFilter)) {
            isMatch = false;
          }
        }

        // Evaluate Work Type Filter
        if (isMatch && search.filters?.workType) {
          const wtFilter = search.filters.workType.toLowerCase().trim();
          if (workTypeLower !== wtFilter) {
            isMatch = false;
          }
        }

        // Evaluate Company Name Filter
        if (isMatch && search.filters?.companyName) {
          const compFilter = search.filters.companyName.toLowerCase().trim();
          if (!companyLower.includes(compFilter)) {
            isMatch = false;
          }
        }

        if (isMatch) {
          const key = `${search.userId.toString()}_${job._id.toString()}`;
          if (!userJobPairs.has(key)) {
            userJobPairs.add(key);
            alertsToCreate.push({
              userId: search.userId,
              savedSearchId: search._id,
              canonicalJobId: job._id,
              isRead: false,
            });
          }
        }
      }

      // 2. Process Active Watches (Company or Title Keyword Matches)
      for (const watch of activeWatches) {
        let isMatch = false;
        const watchVal = watch.value.toLowerCase().trim();

        if (watch.type === "company") {
          // Company watch matches if the company name contains the keyword
          if (companyLower.includes(watchVal)) {
            isMatch = true;
          }
        } else if (watch.type === "title") {
          // Title watch uses exact word boundary match
          let regex = titleWatchRegexCache.get(watchVal);
          if (!regex) {
            regex = new RegExp(`\\b${escapeRegex(watchVal)}\\b`, "i");
            titleWatchRegexCache.set(watchVal, regex);
          }
          if (regex.test(titleLower)) {
            isMatch = true;
          }
        }

        if (isMatch) {
          const key = `${watch.userId.toString()}_${job._id.toString()}`;
          if (!userJobPairs.has(key)) {
            userJobPairs.add(key);
            alertsToCreate.push({
              userId: watch.userId,
              watchId: watch._id,
              canonicalJobId: job._id,
              isRead: false,
            });
          }
        }
      }

      // Batch insert matching alerts
      if (alertsToCreate.length > 0) {
        await Alert.insertMany(alertsToCreate);
        console.log(
          `📡 AlertDispatcher: Triggered ${alertsToCreate.length} alerts for job "${job.jobTitle}"`,
        );
      }
    } catch (error) {
      console.error("❌ AlertDispatcher: Failed to dispatch alerts:", error);
    }
  }
}
