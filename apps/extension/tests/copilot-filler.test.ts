import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  advanceStep,
  attachPdfToFileInput,
  classifyButton,
  collectFields,
  fillFromProfile,
  hasSubmitButton,
} from "../src/autofill/filler.js";

function buildFixtureDom(): void {
  document.body.innerHTML = `
    <form id="apply">
      <label>First name <input id="fn" name="firstName" type="text"></label>
      <label>Email <input id="em" name="email" type="email"></label>
      <label>Phone <input id="ph" name="phone" type="tel"></label>
      <label>Social Security Number <input id="ssn" name="ssn" type="text"></label>
      <label>LinkedIn URL <input id="li" name="linkedin" type="url"></label>
      <label>Why do you want to join? <textarea id="why" name="why"></textarea></label>
      <label>Resume <input id="resumeFile" name="resume" type="file"></label>
      <button type="button" id="nextBtn">Next</button>
      <button type="submit" id="submitBtn">Submit application</button>
    </form>`;
}

describe("copilot filler (#14)", () => {
  beforeEach(() => {
    buildFixtureDom();
  });

  it("collects fillable fields with labels, skipping submit/file controls", () => {
    const fields = collectFields(document);
    const labels = fields.map((f) => f.label);
    expect(labels).toContain("First name");
    expect(labels).toContain("Why do you want to join?");
    expect(fields.find((f) => f.element.id === "resumeFile")).toBeUndefined();
  });

  it("fills profile fields, skips sensitive/no-data, surfaces open questions", () => {
    const report = fillFromProfile(document, {
      firstName: "Ada",
      email: "ada@example.com",
      linkedinUrl: "https://linkedin.com/in/ada",
    });
    expect((document.getElementById("fn") as HTMLInputElement).value).toBe(
      "Ada",
    );
    expect((document.getElementById("em") as HTMLInputElement).value).toBe(
      "ada@example.com",
    );
    expect((document.getElementById("li") as HTMLInputElement).value).toBe(
      "https://linkedin.com/in/ada",
    );
    expect((document.getElementById("ph") as HTMLInputElement).value).toBe("");
    expect((document.getElementById("ssn") as HTMLInputElement).value).toBe("");
    expect(report.skipped).toContainEqual(
      expect.objectContaining({ kind: "sensitive", reason: "sensitive" }),
    );
    expect(report.skipped).toContainEqual(
      expect.objectContaining({ kind: "phone", reason: "no-data" }),
    );
    expect(report.openQuestions).toEqual([
      expect.objectContaining({ label: "Why do you want to join?" }),
    ]);
    // Unfilled-but-learnable: phone (no-data) + unknown textarea are
    // offered for learn-from-user; sensitive SSN is NOT learnable.
    expect(report.unfilledLearnable).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "phone" }),
        expect.objectContaining({ label: "Why do you want to join?" }),
      ]),
    );
    expect(report.unfilledLearnable.some((u) => u.kind === "sensitive")).toBe(
      false,
    );
    expect(report.filled.map((f) => f.kind)).toEqual(
      expect.arrayContaining(["firstName", "email", "linkedin"]),
    );
  });

  it("does not overwrite already-filled fields by default", () => {
    (document.getElementById("fn") as HTMLInputElement).value = "Grace";
    const report = fillFromProfile(document, { firstName: "Ada" });
    expect((document.getElementById("fn") as HTMLInputElement).value).toBe(
      "Grace",
    );
    expect(report.skipped).toContainEqual(
      expect.objectContaining({ kind: "firstName", reason: "already-filled" }),
    );
  });

  it("classifies Next vs Submit buttons", () => {
    expect(
      classifyButton(document.getElementById("nextBtn") as HTMLElement),
    ).toBe("next");
    expect(
      classifyButton(document.getElementById("submitBtn") as HTMLElement),
    ).toBe("submit");
    expect(hasSubmitButton(document)).toBe(true);
  });

  it("advanceStep clicks Next but NEVER the submit button (hard stop)", () => {
    const nextClicked = vi.fn();
    const submitClicked = vi.fn();
    document.getElementById("nextBtn")?.addEventListener("click", nextClicked);
    document
      .getElementById("submitBtn")
      ?.addEventListener("click", submitClicked);

    // AUD-01: while a submit control is visible on the step, the
    // copilot refuses to advance at all.
    const blocked = advanceStep(document);
    expect(blocked.advanced).toBe(false);
    expect(blocked.stoppedBeforeSubmit).toBe(true);
    expect(nextClicked).not.toHaveBeenCalled();
    expect(submitClicked).not.toHaveBeenCalled();

    document.getElementById("submitBtn")?.remove();
    const first = advanceStep(document);
    expect(first.advanced).toBe(true);
    expect(nextClicked).toHaveBeenCalledTimes(1);
    expect(submitClicked).not.toHaveBeenCalled();

    document.getElementById("nextBtn")?.remove();
    const second = advanceStep(document);
    expect(second.advanced).toBe(false);
    expect(submitClicked).not.toHaveBeenCalled();
  });

  it("classifies a dual-signal button as submit (AUD-01 crafted DOM)", () => {
    const crafted = document.createElement("button");
    crafted.type = "button";
    crafted.setAttribute("aria-label", "Next step");
    crafted.textContent = "Submit Application";
    document.body.append(crafted);
    expect(classifyButton(crafted)).toBe("submit");

    const ariaOnly = document.createElement("button");
    ariaOnly.type = "button";
    ariaOnly.setAttribute("aria-label", "Submit application");
    ariaOnly.textContent = "Continue";
    document.body.append(ariaOnly);
    expect(classifyButton(ariaOnly)).toBe("submit");
  });

  it("attachPdfToFileInput assigns the tailored PDF to the file input", () => {
    const b64 = Buffer.from("pdf-bytes").toString("base64");
    const ok = attachPdfToFileInput(document, "Ada_Resume.pdf", b64);
    expect(ok).toBe(true);
    const input = document.getElementById("resumeFile") as HTMLInputElement;
    expect(input.files?.length).toBe(1);
    expect(input.files?.[0].name).toBe("Ada_Resume.pdf");
    expect(input.files?.[0].type).toBe("application/pdf");
  });

  it("fills date-of-birth fields (date + text inputs) from the profile", () => {
    document.body.innerHTML = `
      <form>
        <label>Date of birth <input id="dobDate" name="dob" type="date"></label>
        <label>Date of Birth <input id="dobText" name="dateOfBirth" type="text"></label>
      </form>`;
    const report = fillFromProfile(document, { dateOfBirth: "1990-05-17" });
    expect((document.getElementById("dobDate") as HTMLInputElement).value).toBe(
      "1990-05-17",
    );
    expect((document.getElementById("dobText") as HTMLInputElement).value).toBe(
      "1990-05-17",
    );
    expect(report.filled.map((f) => f.kind)).toEqual(
      expect.arrayContaining(["dateOfBirth", "dateOfBirth"]),
    );
  });

  it("DOB without a profile value becomes an open (vault/AI) question, not a silent skip", () => {
    document.body.innerHTML = `
      <form>
        <label>Date of birth <input id="dobDate" name="dob" type="date"></label>
      </form>`;
    const report = fillFromProfile(document, {});
    expect(report.openQuestions).toEqual([
      expect.objectContaining({ label: "Date of birth" }),
    ]);
    expect(report.unfilledLearnable).toEqual([
      expect.objectContaining({ kind: "dateOfBirth" }),
    ]);
    expect(report.skipped.some((s) => s.kind === "sensitive")).toBe(false);
  });

  it("attach returns false when the page has no file input", () => {
    document.getElementById("resumeFile")?.remove();
    expect(
      attachPdfToFileInput(
        document,
        "r.pdf",
        Buffer.from("x").toString("base64"),
      ),
    ).toBe(false);
  });
});
