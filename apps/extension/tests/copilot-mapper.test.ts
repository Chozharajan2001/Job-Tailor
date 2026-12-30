import { describe, it, expect } from "vitest";
import {
  buildFillPlan,
  classifyField,
  isNeverFillKind,
  valueForKind,
  type FieldDescriptor,
} from "../src/autofill/mapper.js";

function field(partial: Partial<FieldDescriptor>): FieldDescriptor {
  return {
    label: "",
    name: "",
    id: "",
    type: "text",
    autocomplete: "",
    tag: "input",
    ...partial,
  };
}

describe("copilot field mapper (#14)", () => {
  it("classifies common application labels", () => {
    expect(classifyField(field({ label: "First name" }))).toBe("firstName");
    expect(classifyField(field({ label: "Last name" }))).toBe("lastName");
    expect(classifyField(field({ label: "Full name" }))).toBe("fullName");
    expect(classifyField(field({ label: "Email address" }))).toBe("email");
    expect(classifyField(field({ label: "LinkedIn URL" }))).toBe("linkedin");
    expect(classifyField(field({ label: "GitHub profile" }))).toBe("github");
    expect(classifyField(field({ label: "Portfolio" }))).toBe("portfolio");
    expect(classifyField(field({ label: "Website" }))).toBe("website");
    expect(classifyField(field({ label: "Current company" }))).toBe(
      "currentCompany",
    );
    expect(classifyField(field({ label: "Current title" }))).toBe(
      "currentRole",
    );
    expect(classifyField(field({ label: "Phone number" }))).toBe("phone");
    expect(classifyField(field({ label: "Location" }))).toBe("location");
    expect(
      classifyField(
        field({ label: "Tell us about yourself", tag: "textarea" }),
      ),
    ).toBe("summary");
  });

  it("date of birth is a fillable kind (owner decision 2026-12-30)", () => {
    expect(classifyField(field({ label: "Date of birth" }))).toBe(
      "dateOfBirth",
    );
    expect(classifyField(field({ label: "DOB" }))).toBe("dateOfBirth");
    expect(classifyField(field({ label: "Birth date", type: "date" }))).toBe(
      "dateOfBirth",
    );
    expect(isNeverFillKind("dateOfBirth")).toBe(false);
    expect(valueForKind("dateOfBirth", { dateOfBirth: "1990-05-17" })).toBe(
      "1990-05-17",
    );
    expect(valueForKind("dateOfBirth", {})).toBeNull();
  });

  it("autocomplete attributes win over vague labels", () => {
    expect(
      classifyField(field({ label: "Contact", autocomplete: "email" })),
    ).toBe("email");
    expect(
      classifyField(field({ label: "Contact", autocomplete: "given-name" })),
    ).toBe("firstName");
    expect(
      classifyField(field({ label: "Contact", autocomplete: "tel" })),
    ).toBe("phone");
  });

  it("denylist-class labels are sensitive, never mappable", () => {
    for (const label of [
      "Social Security Number",
      "Salary expectation",
      "Passport number",
      "Bank account number",
    ]) {
      expect(classifyField(field({ label }))).toBe("sensitive");
      expect(isNeverFillKind("sensitive")).toBe(true);
    }
    expect(isNeverFillKind("phone")).toBe(true);
    expect(isNeverFillKind("location")).toBe(true);
    expect(isNeverFillKind("email")).toBe(false);
  });

  it("name/id attributes classify when labels are missing", () => {
    expect(classifyField(field({ name: "first_name" }))).toBe("firstName");
    expect(classifyField(field({ id: "emailAddress" }))).toBe("email");
    expect(classifyField(field({ name: "linkedin_url" }))).toBe("linkedin");
  });

  it("valueForKind never invents phone/location/sensitive values", () => {
    const profile = {
      firstName: "Ada",
      email: "ada@example.com",
      skills: ["React", "TypeScript"],
    };
    expect(valueForKind("phone", profile)).toBeNull();
    expect(valueForKind("location", profile)).toBeNull();
    expect(valueForKind("sensitive", profile)).toBeNull();
    expect(valueForKind("skills", profile)).toBe("React, TypeScript");
    expect(valueForKind("email", profile)).toBe("ada@example.com");
  });

  it("buildFillPlan only includes fields with truthful values", () => {
    const fields = [
      field({ label: "First name" }),
      field({ label: "Phone" }),
      field({ label: "LinkedIn URL" }),
      field({ label: "???" }),
    ];
    const plan = buildFillPlan(fields, {
      firstName: "Ada",
      linkedinUrl: "https://linkedin.com/in/ada",
    });
    expect(plan).toEqual([
      { index: 0, kind: "firstName", value: "Ada" },
      { index: 2, kind: "linkedin", value: "https://linkedin.com/in/ada" },
    ]);
  });
});
