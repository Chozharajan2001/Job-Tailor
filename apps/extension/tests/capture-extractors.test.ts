import { describe, it, expect, beforeEach } from "vitest";
import {
  extractIndeedPosting,
  extractLinkedinPosting,
  extractNaukriPosting,
} from "../src/extractors/capture.js";
import type { PageContext } from "../src/types.js";

function ctx(url: string): PageContext {
  return { url, document };
}

describe("posting capture extractors (#14 v2)", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("extracts a LinkedIn posting as a saved-intent draft", () => {
    document.body.innerHTML = `
      <div class="job-details-jobs-unified-top-card__job-title"><h1>Senior Frontend Engineer</h1></div>
      <div class="job-details-jobs-unified-top-card__company-name"><a>Acme Corp</a></div>
      <div class="jobs-description__container"><p>Build dashboards with React at Acme.</p></div>`;
    const draft = extractLinkedinPosting(
      ctx("https://www.linkedin.com/jobs/view/123"),
    );
    expect(draft.platform).toBe("linkedin");
    expect(draft.intent).toBe("saved");
    expect(draft.jobTitle).toBe("Senior Frontend Engineer");
    expect(draft.companyName).toBe("Acme Corp");
    expect(draft.jdRawText).toContain("Build dashboards");
    expect(draft.sourceUrl).toContain("linkedin.com");
  });

  it("extracts an Indeed posting", () => {
    document.body.innerHTML = `
      <h1 class="jobsearch-JobInfoHeader-title">Backend Engineer</h1>
      <div data-testid="inlineHeader-companyName">Beta LLC</div>
      <div id="jobDescriptionText"><p>Design APIs and databases.</p></div>`;
    const draft = extractIndeedPosting(
      ctx("https://in.indeed.com/viewjob?jk=abc"),
    );
    expect(draft.platform).toBe("indeed");
    expect(draft.jobTitle).toBe("Backend Engineer");
    expect(draft.companyName).toBe("Beta LLC");
    expect(draft.jdRawText).toContain("Design APIs");
  });

  it("extracts a Naukri posting", () => {
    document.body.innerHTML = `
      <div class="styles_jd-header-title-wrapper"><h1>Data Analyst</h1></div>
      <div class="styles_jd-header-comp__row"><a>Gamma Analytics</a></div>
      <div id="jobDescription1"><p>Analyze product funnels with SQL.</p></div>`;
    const draft = extractNaukriPosting(
      ctx("https://www.naukri.com/job-listings-data-analyst"),
    );
    expect(draft.platform).toBe("naukri");
    expect(draft.jobTitle).toBe("Data Analyst");
    expect(draft.companyName).toBe("Gamma Analytics");
    expect(draft.jdRawText).toContain("SQL");
  });

  it("falls back to document title when selectors miss", () => {
    document.body.innerHTML = `<main><p>Some role description text that is long enough to pass the forty character threshold for extraction logic in tests.</p></main>`;
    document.title = "Mystery Role | Boards";
    const draft = extractLinkedinPosting(
      ctx("https://www.linkedin.com/jobs/view/999"),
    );
    expect(draft.jobTitle).toBe("Mystery Role");
    expect(draft.companyName).toBe("Unknown company");
  });
});
