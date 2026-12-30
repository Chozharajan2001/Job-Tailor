import { describe, it, expect } from "vitest";
import {
  boardListUrl,
  classifyBoardResponse,
  dedupeCandidates,
  type SeedCandidate,
} from "../services/seed-validation.service.js";

describe("boardListUrl (#21)", () => {
  it("builds the public list endpoint per connector", () => {
    expect(boardListUrl("greenhouse", "acme")).toBe(
      "https://boards-api.greenhouse.io/v1/boards/acme/jobs",
    );
    expect(boardListUrl("lever", "acme")).toBe(
      "https://api.lever.co/v0/postings/acme?mode=json",
    );
    expect(boardListUrl("ashby", "acme")).toBe(
      "https://api.ashbyhq.com/posting-api/job-board/acme?includeCompensation=false",
    );
  });
});

describe("classifyBoardResponse (#21)", () => {
  it("verifies greenhouse/ashby job arrays and counts them", () => {
    expect(
      classifyBoardResponse("greenhouse", 200, { jobs: [{}, {}] }),
    ).toEqual({ classification: "verified", jobCount: 2 });
    expect(classifyBoardResponse("ashby", 200, { jobs: [] })).toEqual({
      classification: "verified-empty",
      jobCount: 0,
    });
  });

  it("verifies lever/remoteok bare arrays", () => {
    expect(classifyBoardResponse("lever", 200, [{}])).toEqual({
      classification: "verified",
      jobCount: 1,
    });
    expect(classifyBoardResponse("remoteok", 200, [])).toEqual({
      classification: "verified-empty",
      jobCount: 0,
    });
  });

  it("marks non-200 and malformed 200 payloads dead", () => {
    expect(
      classifyBoardResponse("greenhouse", 404, { jobs: [] }).classification,
    ).toBe("dead");
    expect(
      classifyBoardResponse("greenhouse", 200, { error: "nope" })
        .classification,
    ).toBe("dead");
    expect(
      classifyBoardResponse("lever", 200, { jobs: [] }).classification,
    ).toBe("dead");
    expect(classifyBoardResponse("ashby", 500, undefined).classification).toBe(
      "dead",
    );
  });
});

describe("dedupeCandidates (#21)", () => {
  const existing: SeedCandidate[] = [
    { name: "Old", connectorType: "greenhouse", companyId: "acme" },
  ];

  it("skips already-seeded pairs and intra-list duplicates", () => {
    const candidates: SeedCandidate[] = [
      { name: "Acme Dup", connectorType: "greenhouse", companyId: "acme" },
      { name: "NewCo", connectorType: "lever", companyId: "newco" },
      { name: "NewCo Again", connectorType: "lever", companyId: "newco" },
      { name: "Case Dup", connectorType: "lever", companyId: "NEWCO" },
    ];
    expect(dedupeCandidates(candidates, existing)).toEqual([
      { name: "NewCo", connectorType: "lever", companyId: "newco" },
    ]);
  });
});
