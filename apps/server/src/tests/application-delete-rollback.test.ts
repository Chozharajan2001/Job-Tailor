/**
 * Job.status rollback on application delete (#L-batch): createApplication
 * mirrors the application status onto Job.status; deleting the application
 * must revert a mirroring job to "saved" instead of leaving it stranded.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import mongoose from "mongoose";
import { Application } from "../models/Application.model.js";
import { Job } from "../models/Job.model.js";
import { User } from "../models/User.model.js";
import { deleteApplication } from "../controllers/application.controller.js";
import { connectTestDb, disconnectTestDb } from "./helpers/test-db.js";

process.env.NODE_ENV = "test";

let testUserId: mongoose.Types.ObjectId;

function mockRes() {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

async function makeJobAndApp(jobStatus: string, appStatus: string) {
  const job = await Job.create({
    userId: testUserId,
    jobTitle: "Rollback Engineer",
    companyName: "Acme Corp",
    status: jobStatus,
    jdRawText: "JD text for rollback tests.",
    appliedDate: new Date(),
  });
  const application = await Application.create({
    userId: testUserId,
    jobId: job._id,
    status: appStatus,
    previousStatus: [],
    timelineEvents: [],
    reminders: [],
    callbackReceived: false,
  });
  return { job, application };
}

beforeAll(async () => {
  await connectTestDb();
  const user = await User.create({
    email: "rollback@example.com",
    passwordHash:
      "$2b$10$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ012345",
    firstName: "Roll",
    lastName: "Back",
  });
  testUserId = user._id as mongoose.Types.ObjectId;
});

afterAll(async () => {
  await Application.deleteMany({ userId: testUserId });
  await Job.deleteMany({ userId: testUserId });
  await User.deleteMany({ _id: testUserId });
  await disconnectTestDb();
});

afterEach(async () => {
  await Application.deleteMany({ userId: testUserId });
  await Job.deleteMany({ userId: testUserId });
});

describe("deleteApplication Job.status rollback (#L-batch)", () => {
  it("reverts a mirroring job status to saved and clears appliedDate", async () => {
    const { job, application } = await makeJobAndApp("applied", "applied");
    const res = mockRes();
    await deleteApplication(
      {
        user: { userId: testUserId.toString() },
        params: { id: application._id.toString() },
      } as never,
      res as never,
    );
    expect(res.statusCode).toBe(200);
    expect(
      await Application.findById(application._id).lean().exec(),
    ).toBeNull();
    const updatedJob = await Job.findById(job._id).lean().exec();
    expect(updatedJob?.status).toBe("saved");
    expect(updatedJob?.appliedDate).toBeFalsy();
  });

  it("leaves the job status alone when it no longer mirrors the application", async () => {
    const { job, application } = await makeJobAndApp("interview", "applied");
    const res = mockRes();
    await deleteApplication(
      {
        user: { userId: testUserId.toString() },
        params: { id: application._id.toString() },
      } as never,
      res as never,
    );
    expect(res.statusCode).toBe(200);
    const updatedJob = await Job.findById(job._id).lean().exec();
    expect(updatedJob?.status).toBe("interview");
  });

  it("404s and touches nothing for another user's application", async () => {
    const { job, application } = await makeJobAndApp("applied", "applied");
    const res = mockRes();
    await deleteApplication(
      {
        user: { userId: new mongoose.Types.ObjectId().toString() },
        params: { id: application._id.toString() },
      } as never,
      res as never,
    );
    expect(res.statusCode).toBe(404);
    expect(
      await Application.findById(application._id).lean().exec(),
    ).not.toBeNull();
    const unchanged = await Job.findById(job._id).lean().exec();
    expect(unchanged?.status).toBe("applied");
  });
});
