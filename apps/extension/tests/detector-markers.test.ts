import { describe, it, expect } from "vitest";
import { greenhouseDetector } from "../src/detectors/greenhouse.js";
import { leverDetector } from "../src/detectors/lever.js";
import { ashbyDetector } from "../src/detectors/ashby.js";
import { workdayDetector } from "../src/detectors/workday.js";

/**
 * Heading-scoped confirmation fixtures (#11 hardening).
 *
 * The pre-hardening detectors required confirmation copy anywhere in
 * the body PLUS any of (main|h1|h2|form|section...) somewhere on the
 * page - chrome every posting page has. These fixtures model realistic
 * posting pages (job-title heading + form + FAQ/footer copy containing
 * the confirmation phrases): they must NOT fire. Confirmation copy
 * inside a heading must fire even without the old chrome markers.
 * Fixtures pin our assumptions, not live DOMs (real-DOM gate is manual).
 */

function docWith(bodyHtml: string, title = ""): Document {
  document.title = title;
  document.body.innerHTML = bodyHtml;
  return document;
}

describe("greenhouse heading-scoped marker", () => {
  it("does not fire on a posting page whose FAQ/body copy matches", () => {
    expect(
      greenhouseDetector.isApplicationSubmitted({
        url: "https://boards.greenhouse.io/acme/jobs/123",
        document: docWith(
          `<main><div id="app">
             <h1>Senior Engineer</h1>
             <form><input /></form>
             <p>Thanks for applying early - we reply within a week.</p>
             <p>An application submitted successfully means it is under review.</p>
           </div></main>`,
        ),
      }),
    ).toBe(false);
  });

  it("fires when a heading carries the confirmation copy", () => {
    expect(
      greenhouseDetector.isApplicationSubmitted({
        url: "https://boards.greenhouse.io/acme/jobs/123/application",
        document: docWith("<h2>Application submitted</h2>"),
      }),
    ).toBe(true);
  });
});

describe("lever heading-scoped marker", () => {
  it("does not fire on a posting page (form + body copy are not markers)", () => {
    expect(
      leverDetector.isApplicationSubmitted({
        url: "https://jobs.lever.co/acme/abc-123",
        document: docWith(
          `<h1>Backend Engineer</h1>
           <form class="application-form"><input /></form>
           <p>Once your application submitted, expect an email from us.</p>`,
        ),
      }),
    ).toBe(false);
  });

  it("fires when a heading carries the confirmation copy", () => {
    expect(
      leverDetector.isApplicationSubmitted({
        url: "https://jobs.lever.co/acme/abc-123/apply",
        document: docWith("<h2>Thanks for your application</h2>"),
      }),
    ).toBe(true);
  });
});

describe("ashby heading-scoped marker", () => {
  it("does not fire on a posting page with footer copy", () => {
    expect(
      ashbyDetector.isApplicationSubmitted({
        url: "https://jobs.ashbyhq.com/acme/123",
        document: docWith(
          `<main>
             <h1>Product Designer</h1>
             <form><input /></form>
             <footer><p>Thank you for applying to our partner company.</p></footer>
           </main>`,
        ),
      }),
    ).toBe(false);
  });

  it("fires when a heading carries the confirmation copy", () => {
    expect(
      ashbyDetector.isApplicationSubmitted({
        url: "https://jobs.ashbyhq.com/acme/123",
        document: docWith("<h1>Application complete</h1>"),
      }),
    ).toBe(true);
  });
});

describe("workday heading-scoped marker", () => {
  it("does not fire on a posting page with help-text copy", () => {
    expect(
      workdayDetector.isApplicationSubmitted({
        url: "https://acme.wd1.myworkdayjobs.com/en-US/Ext/job/x/JR-1",
        document: docWith(
          `<section><h1>Data Engineer</h1></section>
           <div>Help: Thank you for your application - confirmation emails are instant.</div>`,
          "Data Engineer",
        ),
      }),
    ).toBe(false);
  });

  it("fires on a confirmation heading without section chrome", () => {
    expect(
      workdayDetector.isApplicationSubmitted({
        url: "https://acme.wd1.myworkdayjobs.com/x",
        document: docWith(
          "<h2>Thank you for your application</h2>",
          "Confirmation",
        ),
      }),
    ).toBe(true);
  });
});

describe("AUD-44 URL/title-only signals never fire alone", () => {
  it("greenhouse: does not fire on a thank-you URL with no confirmation heading", () => {
    expect(
      greenhouseDetector.isApplicationSubmitted({
        url: "https://boards.greenhouse.io/acme/jobs/123/thank-you",
        document: docWith("<p>whatever</p>", "Acme"),
      }),
    ).toBe(false);
  });

  it("greenhouse: does not fire on a thank-you URL with only a job-title heading", () => {
    expect(
      greenhouseDetector.isApplicationSubmitted({
        url: "https://boards.greenhouse.io/acme/jobs/123/thank-you",
        document: docWith("<h1>Senior Engineer</h1><p>done</p>", "Acme"),
      }),
    ).toBe(false);
  });

  it("lever: does not fire on a thank-you URL with no confirmation heading", () => {
    expect(
      leverDetector.isApplicationSubmitted({
        url: "https://jobs.lever.co/acme/abc-123/thank-you",
        document: docWith("<p>done</p>"),
      }),
    ).toBe(false);
  });

  it("ashby: does not fire on an applications/success URL with no confirmation heading", () => {
    expect(
      ashbyDetector.isApplicationSubmitted({
        url: "https://jobs.ashbyhq.com/acme/uuid/applications/success/abc",
        document: docWith("<p>done</p>"),
      }),
    ).toBe(false);
  });

  it("workday: does not fire on an Application Complete title with no confirmation heading", () => {
    expect(
      workdayDetector.isApplicationSubmitted({
        url: "https://acme.wd1.myworkdayjobs.com/en-US/Ext/job/x/JR-1/apply",
        document: docWith("<p>ok</p>", "Application Complete"),
      }),
    ).toBe(false);
  });

  it("workday: does not fire on an Application Complete title with only a job-title heading", () => {
    expect(
      workdayDetector.isApplicationSubmitted({
        url: "https://acme.wd1.myworkdayjobs.com/x",
        document: docWith("<h1>Data Engineer</h1>", "Application Complete"),
      }),
    ).toBe(false);
  });
});

describe("AUD-44 URL/title corroborate a generic confirmation heading", () => {
  it("greenhouse: fires on a thank-you URL + generic thank-you heading", () => {
    expect(
      greenhouseDetector.isApplicationSubmitted({
        url: "https://boards.greenhouse.io/acme/jobs/123/thank-you",
        document: docWith("<h2>Thank you!</h2>"),
      }),
    ).toBe(true);
  });

  it("greenhouse: a generic thank-you heading alone (no corroborating URL) does not fire", () => {
    expect(
      greenhouseDetector.isApplicationSubmitted({
        url: "https://boards.greenhouse.io/acme/jobs/123",
        document: docWith("<h2>Thank you!</h2>"),
      }),
    ).toBe(false);
  });

  it("lever: fires on a thank-you URL + generic thank-you heading", () => {
    expect(
      leverDetector.isApplicationSubmitted({
        url: "https://jobs.lever.co/acme/abc-123/thank-you",
        document: docWith("<h2>Thank you!</h2>"),
      }),
    ).toBe(true);
  });

  it("ashby: fires on an applications/success URL + generic thank-you heading", () => {
    expect(
      ashbyDetector.isApplicationSubmitted({
        url: "https://jobs.ashbyhq.com/acme/uuid/applications/success/abc",
        document: docWith("<h2>Thank you!</h2>"),
      }),
    ).toBe(true);
  });

  it("workday: fires on an Application Complete title + generic thank-you heading", () => {
    expect(
      workdayDetector.isApplicationSubmitted({
        url: "https://acme.wd1.myworkdayjobs.com/x",
        document: docWith("<h2>Thank you!</h2>", "Application Complete"),
      }),
    ).toBe(true);
  });

  it("workday: a generic thank-you heading alone (no corroborating title) does not fire", () => {
    expect(
      workdayDetector.isApplicationSubmitted({
        url: "https://acme.wd1.myworkdayjobs.com/x",
        document: docWith("<h2>Thank you!</h2>", "Data Engineer"),
      }),
    ).toBe(false);
  });

  it("workday: fires on an Application complete heading even without a title signal", () => {
    expect(
      workdayDetector.isApplicationSubmitted({
        url: "https://acme.wd1.myworkdayjobs.com/x",
        document: docWith("<h2>Application complete</h2>", "Confirmation"),
      }),
    ).toBe(true);
  });
});
