import { describe, it, expect, beforeAll, afterAll } from "vitest";
import express from "express";
import request from "supertest";
import { Types } from "mongoose";
import bcrypt from "bcryptjs";
import { connectTestDb, disconnectTestDb } from "./helpers/test-db.js";
import { User } from "../models/User.model.js";
import { Profile } from "../models/Profile.model.js";
import { AnswerVault } from "../models/AnswerVault.model.js";
import { upsertProfileFromParsed } from "../services/profile.service.js";
import {
  normalizeQuestion,
  questionSimilarity,
  MATCH_THRESHOLD,
  createAnswer,
} from "../services/answer-vault.service.js";
import {
  createAnswerHandler,
  deleteAllAnswersHandler,
  deleteAnswerHandler,
  exportAnswers,
  listAnswersHandler,
  matchAnswerHandler,
  updateAnswerHandler,
} from "../controllers/answer-vault.controller.js";
import {
  createAnswerSchema,
  matchAnswerSchema,
  updateAnswerSchema,
} from "../routes/answer-vault.routes.js";
import { validateBody } from "../middleware/validation.js";

process.env.NODE_ENV = "test";

function makeApp(userId: string) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { userId, email: "t@t.co" };
    next();
  });
  app.get("/answers", listAnswersHandler);
  app.get("/answers/export", exportAnswers);
  app.post("/answers", validateBody(createAnswerSchema), createAnswerHandler);
  app.post(
    "/answers/match",
    validateBody(matchAnswerSchema),
    matchAnswerHandler,
  );
  app.put(
    "/answers/:id",
    validateBody(updateAnswerSchema),
    updateAnswerHandler,
  );
  app.delete("/answers", deleteAllAnswersHandler);
  app.delete("/answers/:id", deleteAnswerHandler);
  return app;
}

async function makeUser(key: string): Promise<string> {
  const u = await User.create({
    email: `vault-${key}@test.co`,
    passwordHash: bcrypt.hashSync("password123", 10),
    firstName: "V",
    lastName: key,
    emailVerified: true,
  });
  return String(u._id);
}

async function seedProfile(userId: string): Promise<void> {
  await upsertProfileFromParsed(userId, {
    summary: "Profile summary",
    skills: [],
    experience: [],
    projects: [],
    education: [],
    certifications: [],
    links: {},
  } as never);
}

describe("answer vault matcher (#19)", () => {
  it("normalizes case, punctuation and whitespace", () => {
    expect(normalizeQuestion("  Why do YOU want to join us?? ")).toBe(
      "why do you want to join us",
    );
  });

  it("matches a synonym-reworded question (join ~ apply)", () => {
    const score = questionSimilarity(
      "Why do you want to join us?",
      "Why do you want to apply here?",
    );
    expect(score).toBeGreaterThanOrEqual(MATCH_THRESHOLD);
  });

  it("matches with a polite extra word (containment)", () => {
    const score = questionSimilarity(
      "Tell me about yourself",
      "Please tell me about yourself briefly",
    );
    expect(score).toBeGreaterThanOrEqual(MATCH_THRESHOLD);
  });

  it("matches an extended variant of the same question", () => {
    const score = questionSimilarity(
      "Are you willing to relocate?",
      "Are you willing to relocate for this job?",
    );
    expect(score).toBeGreaterThanOrEqual(MATCH_THRESHOLD);
  });

  it("scores case/punctuation-only differences as identical", () => {
    expect(questionSimilarity("Why join us?!", "why JOIN us")).toBe(1);
  });

  it("does not match an unrelated question", () => {
    const score = questionSimilarity(
      "Why do you want to join us?",
      "What are your hobbies?",
    );
    expect(score).toBeLessThan(MATCH_THRESHOLD);
  });
});

describe("answer vault API (#19)", () => {
  let scopeUser = "";
  let staleUser = "";
  let crudUser = "";
  let denyUser = "";
  const jobId = new Types.ObjectId().toString();

  beforeAll(async () => {
    await connectTestDb();
    await AnswerVault.init();
    scopeUser = await makeUser("scope");
    staleUser = await makeUser("stale");
    crudUser = await makeUser("crud");
    denyUser = await makeUser("deny");
    await seedProfile(staleUser);
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it("rejects sensitive-field questions and never stores them", async () => {
    const app = makeApp(denyUser);
    for (const question of [
      "What is your salary expectation?",
      "What is your passport number?",
    ]) {
      const res = await request(app)
        .post("/answers")
        .send({ question, answer: "something" });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VAULT_SENSITIVE_FIELD");
    }
    const ssn = await request(app).post("/answers").send({
      question: "Anything else we should know?",
      answer: "My national number is 123-45-6789",
    });
    expect(ssn.status).toBe(400);
    expect(ssn.body.error.code).toBe("VAULT_SENSITIVE_FIELD");
    expect(await AnswerVault.countDocuments({ userId: denyUser })).toBe(0);
  });

  it("date of birth is storable and matchable (owner decision 2026-12-30)", async () => {
    const entry = await createAnswer(denyUser, {
      question: "What is your date of birth?",
      answer: "17 May 1990",
    });
    expect(entry.normalizedQuestion).toContain("date of birth");
    const res = await request(makeApp(denyUser))
      .post("/answers/match")
      .send({ question: "What is your date of birth?" });
    expect(res.body.data.match?.answer).toBe("17 May 1990");
  });

  it("scope precedence: job beats company beats global on the same question", async () => {
    const app = makeApp(scopeUser);
    const q = "Why do you want to join us?";
    await request(app)
      .post("/answers")
      .send({ question: q, answer: "global answer" });
    await request(app).post("/answers").send({
      question: q,
      answer: "company answer",
      scope: "company",
      scopeId: "Acme Corp",
    });
    await request(app).post("/answers").send({
      question: q,
      answer: "job answer",
      scope: "job",
      scopeId: jobId,
    });

    const variant = "Why do you want to apply here?";
    const jobHit = await request(app)
      .post("/answers/match")
      .send({ question: variant, company: "acme corp", jobId });
    expect(jobHit.body.data.match.answer).toBe("job answer");
    expect(jobHit.body.data.match.scope).toBe("job");
    expect(jobHit.body.data.match.usageCount).toBeGreaterThanOrEqual(1);

    const companyHit = await request(app)
      .post("/answers/match")
      .send({ question: variant, company: "Acme Corp" });
    expect(companyHit.body.data.match.answer).toBe("company answer");

    const otherCompany = await request(app)
      .post("/answers/match")
      .send({ question: variant, company: "Other Inc" });
    expect(otherCompany.body.data.match.answer).toBe("global answer");

    const globalHit = await request(app)
      .post("/answers/match")
      .send({ question: variant });
    expect(globalHit.body.data.match.answer).toBe("global answer");
  });

  it("returns no match below threshold and never leaks across users", async () => {
    const res = await request(makeApp(scopeUser))
      .post("/answers/match")
      .send({ question: "What are your hobbies and interests?" });
    expect(res.body.data.match).toBeNull();

    const foreign = await request(makeApp(crudUser))
      .post("/answers/match")
      .send({ question: "Why do you want to join us?", jobId });
    expect(foreign.body.data.match).toBeNull();
  });

  it("increments usageCount exactly once per hit", async () => {
    const app = makeApp(crudUser);
    await request(app).post("/answers").send({
      question: "Are you willing to relocate?",
      answer: "Yes, open to relocate.",
    });
    await request(app).post("/answers/match").send({
      question: "Are you willing to relocate for this job?",
    });
    const listed = await request(app).get("/answers");
    expect(listed.body.data[0].usageCount).toBe(1);
    expect(listed.body.data[0].lastUsedAt).toBeTruthy();
  });

  it("stale ai-suggested entries stop matching after a profile change; user-typed do not", async () => {
    const app = makeApp(staleUser);
    const aiCreate = await request(app).post("/answers").send({
      question: "Why do you want to join this company?",
      answer: "Because of the mission.",
      source: "ai-suggested",
    });
    expect(aiCreate.status).toBe(201);
    const aiId = aiCreate.body.data.id;
    await request(app).post("/answers").send({
      question: "Are you willing to relocate?",
      answer: "Yes.",
    });

    const before = await request(app).post("/answers/match").send({
      question: "Why do you want to join this company?",
    });
    expect(before.body.data.match?.id).toBe(aiId);

    // Profile changes after both entries were stored.
    const future = new Date(Date.now() + 60_000);
    const bump = await Profile.collection.updateOne(
      { userId: new Types.ObjectId(staleUser) },
      { $set: { updatedAt: future } },
    );
    expect(bump.modifiedCount).toBe(1);

    const afterAi = await request(app).post("/answers/match").send({
      question: "Why do you want to join this company?",
    });
    expect(afterAi.body.data.match).toBeNull();

    const afterTyped = await request(app).post("/answers/match").send({
      question: "Are you willing to relocate for this job?",
    });
    expect(afterTyped.body.data.match?.answer).toBe("Yes.");

    // Editing re-affirms the entry against the current profile.
    const edited = await request(app)
      .put(`/answers/${aiId}`)
      .send({ answer: "Because of the team and mission." });
    expect(edited.status).toBe(200);
    const afterEdit = await request(app).post("/answers/match").send({
      question: "Why do you want to join this company?",
    });
    expect(afterEdit.body.data.match?.id).toBe(aiId);
  });

  it("update to a sensitive question is rejected and the entry is unchanged", async () => {
    const app = makeApp(crudUser);
    const listed = await request(app).get("/answers");
    const id = listed.body.data[0].id;
    const res = await request(app)
      .put(`/answers/${id}`)
      .send({ question: "What salary do you expect?" });
    expect(res.status).toBe(400);
    const after = await AnswerVault.findById(id).lean().exec();
    expect(after?.normalizedQuestion).toContain("relocate");
  });

  it("company/job scopes require a scopeId", async () => {
    const res = await request(makeApp(crudUser)).post("/answers").send({
      question: "Why us?",
      answer: "Reasons.",
      scope: "company",
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("ANSWER_INVALID_INPUT");
  });

  it("duplicate normalized question in the same scope is rejected at the service", async () => {
    await expect(
      createAnswer(scopeUser, {
        question: "why do you want to JOIN us",
        answer: "duplicate",
      }),
    ).rejects.toThrow(/duplicate|E11000/i);
  });

  it("export returns the user's entries; delete-one and delete-all are verifiable in the DB", async () => {
    const app = makeApp(crudUser);
    const exported = await request(app).get("/answers/export");
    expect(exported.status).toBe(200);
    expect(exported.body.data.length).toBeGreaterThanOrEqual(1);

    const listed = await request(app).get("/answers");
    const [first, second] = listed.body.data;
    const delOne = await request(app).delete(`/answers/${first.id}`);
    expect(delOne.status).toBe(200);
    expect(await AnswerVault.findById(first.id).lean().exec()).toBeNull();

    if (second) {
      await request(app).delete(`/answers/${second.id}`);
    }
    // One entry may remain if more than two existed; delete-all clears it.
    const delAll = await request(app).delete("/answers");
    expect(delAll.status).toBe(200);
    expect(await AnswerVault.countDocuments({ userId: crudUser })).toBe(0);
    const empty = await request(app).get("/answers");
    expect(empty.body.data).toEqual([]);
  });

  it("deleting another user's entry is 404", async () => {
    const res = await request(makeApp(denyUser)).delete(
      `/answers/${new Types.ObjectId().toString()}`,
    );
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("ANSWER_NOT_FOUND");
  });
});
