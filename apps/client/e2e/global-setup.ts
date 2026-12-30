/**
 * E2E harness (#11): boots the REAL API against an in-memory Mongo and
 * seeds a deterministic world, because neither the app nor CI can rely
 * on a pre-provisioned database or live AI keys:
 *
 * 1. MongoMemoryServer (same mechanism as the server unit tests).
 * 2. API spawned via tsx with length-valid JWT secrets. NODE_ENV must
 *    NOT be "test": app.ts deliberately binds no port in test mode
 *    (supertest imports it in-process), which would hang the health
 *    poll. "development" + no AI keys = deterministic degraded paths
 *    (the AI-required check only applies to production).
 * 3. Seeded via the public API where possible (register -> verify flag
 *    via driver -> login -> create job), then parsedJD + a full profile
 *    are planted via the driver: parseJD hard-requires a provider, and
 *    the profile PUT schema only exposes summary/links, so tailoring
 *    inputs cannot be API-seeded whole. This mirrors what a connector
 *    ingest + profile setup would produce.
 *
 * The Vite client is started by playwright.config's webServer block.
 */
import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MongoMemoryServer } from "mongodb-memory-server";
import { MongoClient, ObjectId } from "mongodb";
import {
  E2E_API_PORT,
  E2E_API_URL,
  E2E_CLIENT_PORT,
  E2E_JOB,
  E2E_USER,
} from "./support/constants.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_ROOT = path.resolve(HERE, "..");
const SERVER_ROOT = path.resolve(CLIENT_ROOT, "../server");

interface Harness {
  mongo: MongoMemoryServer;
  process: ChildProcess;
}

async function globalSetup(): Promise<void> {
  const mongo = await MongoMemoryServer.create();
  const uri = mongo.getUri("jobtailor-e2e");

  const apiProcess = spawn(
    process.execPath,
    ["--import", "tsx", "src/app.ts"],
    {
      cwd: SERVER_ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        NODE_ENV: "development",
        PORT: String(E2E_API_PORT),
        MONGODB_URI: uri,
        JWT_SECRET: "e2e-only-jwt-secret-for-local-smoke-0123456789abcdef",
        JWT_REFRESH_SECRET:
          "e2e-only-refresh-secret-for-local-smoke-0123456789abcde",
        REGISTRATION_MODE: "open",
        // Deterministically AI-off even on a dev machine whose .env
        // has (possibly dead) provider keys: dotenv never overrides
        // variables already present in the environment.
        OPENAI_API_KEY: "",
        GEMINI_API_KEY: "",
        NVIDIA_NIM_API_KEY: "",
        NVIDIA_NIM_BASE_URL: "",
        CORS_ORIGIN: `http://127.0.0.1:${E2E_CLIENT_PORT}`,
        FRONTEND_URL: `http://127.0.0.1:${E2E_CLIENT_PORT}`,
      },
    },
  );
  apiProcess.stdout?.on("data", (d) => process.stdout.write(`[api] ${d}`));
  apiProcess.stderr?.on("data", (d) => process.stderr.write(`[api] ${d}`));

  const harness: Harness = { mongo, process: apiProcess };
  (globalThis as Record<string, unknown>).__e2eHarness = harness;

  await waitForHealth();

  const client = new MongoClient(uri);
  await client.connect();
  try {
    await seed(client);
  } finally {
    await client.close();
  }
}

async function api<T>(
  method: string,
  urlPath: string,
  body?: unknown,
  token?: string,
): Promise<T> {
  const res = await fetch(`${E2E_API_URL}${urlPath}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json()) as { data?: T; error?: { message?: string } };
  if (!res.ok) {
    throw new Error(
      `E2E seed ${method} ${urlPath} failed (${res.status}): ${JSON.stringify(json.error ?? json)}`,
    );
  }
  return json.data as T;
}

async function seed(client: MongoClient): Promise<void> {
  const db = client.db("jobtailor-e2e");

  // Register through the real API, then flip the verification flag the
  // seeded account needs to log in (no SMTP in the harness).
  await api("POST", "/auth/register", E2E_USER);
  const verified = await db
    .collection("users")
    .updateOne({ email: E2E_USER.email }, { $set: { emailVerified: true } });
  if (verified.modifiedCount !== 1) {
    throw new Error("E2E seed: could not verify seeded user");
  }
  const user = await db.collection("users").findOne({ email: E2E_USER.email });
  if (!user) throw new Error("E2E seed: user missing after register");

  const login = await api<{ accessToken: string }>("POST", "/auth/login", {
    email: E2E_USER.email,
    password: E2E_USER.password,
  });

  // Job via the real API (Mongoose defaults applied), then plant the
  // parsedJD a connector ingest would have produced - parseJD itself
  // needs a live AI provider, which the harness deliberately lacks.
  const created = await api<{ job: { _id: string } }>(
    "POST",
    "/jobs",
    {
      companyName: E2E_JOB.companyName,
      jobTitle: E2E_JOB.jobTitle,
      jdRawText:
        "E2E Corp is hiring a Senior Frontend Engineer to build React dashboards with TypeScript.",
    },
    login.accessToken,
  );
  const parsedJD = {
    summary: "Senior Frontend Engineer building React dashboards",
    requiredSkills: ["React", "TypeScript"],
    preferredSkills: ["CSS"],
    seniorityLevel: "senior",
    focusWeights: { frontend: 80, backend: 20, devops: 0, ai: 0, mobile: 0 },
    responsibilities: ["Build accessible dashboards"],
    qualifications: ["Strong React and TypeScript"],
    niceToHaves: [],
    tone: "technical",
  };
  await db
    .collection("jobs")
    .updateOne({ _id: new ObjectId(created.job._id) }, { $set: { parsedJD } });

  // Full profile via driver (PUT /profile only exposes summary/links).
  const now = new Date();
  await db.collection("profiles").insertOne({
    userId: user._id,
    summary: "Frontend engineer with React and TypeScript experience.",
    skills: [
      {
        name: "React",
        category: "frontend",
        yearsOfExperience: 5,
        proficiency: "expert",
        isHighlighted: true,
      },
      {
        name: "TypeScript",
        category: "frontend",
        yearsOfExperience: 4,
        proficiency: "advanced",
        isHighlighted: false,
      },
    ],
    experience: [
      {
        role: "Frontend Engineer",
        company: "Acme",
        startDate: "2021-01",
        endDate: null,
        location: "Remote",
        isCurrentRole: true,
        bullets: [
          {
            id: "e2e-b1",
            text: "Built React dashboards with TypeScript",
            tags: ["frontend"],
          },
        ],
      },
    ],
    projects: [],
    education: [],
    certifications: [],
    links: {},
    createdAt: now,
    updatedAt: now,
  });
}

async function waitForHealth(): Promise<void> {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${E2E_API_PORT}/health`);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("E2E harness: API did not become healthy in 90s");
}

export default globalSetup;
