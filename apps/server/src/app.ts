import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import { pinoHttp } from "pino-http";
import { randomUUID } from "crypto";
import { config, validateConfig } from "./config/index.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { errorHandler, asyncHandler } from "./middleware/error-handler.js";
import { startStaleCleanupScheduler } from "./jobs/stale-cleanup.job.js";
import { startEmailDigestScheduler } from "./jobs/email-digest.job.js";
import { startGamificationRolloverScheduler } from "./jobs/gamification-season.job.js";
import { closePdfBrowser } from "./services/pdf-generator.service.js";
import { logger } from "./utils/logger.js";

// Validate environment config
validateConfig();

const app = express();

// Behind Render/Vercel proxies this gives us the real client IP
// (correct rate-limit keys and audit-log attribution)
app.set("trust proxy", 1);

// ─── Security Middleware ────────────────────────────────────────────
app.use(helmet());
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (mobile apps, curl, etc.)
      if (!origin) return callback(null, true);

      const allowedOrigins = Array.isArray(config.corsOrigin)
        ? config.corsOrigin
        : [config.corsOrigin];

      if (allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error("Not allowed by CORS"));
      }
    },
    credentials: true,
  }),
);

// ─── Rate Limiting ─────────────────────────────────────────────────
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: config.nodeEnv === "production" ? 100 : 500,
  message: {
    success: false,
    error: {
      code: "RATE_LIMITED",
      message: "Too many requests, please try again later.",
    },
  },
});
app.use("/api/", limiter);

// ─── Body Parsing ──────────────────────────────────────────────────
// AUD-38 (evaluated, kept): the global 10mb limit stays. Full resume
// content legitimately travels as JSON (PUT /resumes/:id and profile
// saves from the client editor), so lowering the global cap risks
// breaking resume saves, and Express body-parsers cannot be narrowed
// per-route after the global parser has consumed the body without a
// path-conditional parser split. Per-field Zod caps in the route
// schemas bound the expensive fields instead.
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));
app.use(cookieParser());

// ─── Request Logging (structured, with correlation IDs) ────────────
app.use(
  pinoHttp({
    logger,
    genReqId: (req, res) => {
      const id = (req.headers["x-request-id"] as string) || randomUUID();
      res.setHeader("X-Request-Id", id);
      return id;
    },
    autoLogging: {
      // Health checks would flood the logs
      ignore: (req) => req.url === "/health",
    },
  }),
);

// ─── Health Check ──────────────────────────────────────────────────
app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

// ─── API Routes (to be added in Phase 2+) ─────────────────────────
app.use("/api/v1/auth", (await import("./routes/auth.routes.js")).default);
app.use(
  "/api/v1/profile",
  (await import("./routes/profile.routes.js")).default,
);
app.use("/api/v1/jobs", (await import("./routes/job.routes.js")).default);
app.use("/api/v1/resumes", (await import("./routes/resume.routes.js")).default);
// Extension endpoint. Registered BEFORE the JWT-protected /applications
// router so the `authenticate` middleware does not gate it; instead the
// request is guarded by `authenticateByApiKey` inline here.
app.post(
  "/api/v1/applications/from-extension",
  (await import("./middleware/api-key-auth.js")).authenticateByApiKey,
  (await import("./controllers/application-extension.controller.js"))
    .createFromExtension,
);

// Copilot endpoints (#14): API-key auth, background worker only.
const copilot = await import("./controllers/extension-copilot.controller.js");
const copilotAuth = (await import("./middleware/api-key-auth.js"))
  .authenticateByApiKey;
const copilotValidate = (await import("./middleware/validation.js"))
  .validateBody;
app.get(
  "/api/v1/extension/autofill-profile",
  copilotAuth,
  copilot.getAutofillProfile,
);
app.post(
  "/api/v1/extension/answer-match",
  copilotAuth,
  copilotValidate(copilot.answerMatchSchema),
  copilot.answerMatch,
);
app.post(
  "/api/v1/extension/ai-answer",
  copilotAuth,
  copilotValidate(copilot.aiAnswerSchema),
  copilot.aiAnswer,
);
app.post(
  "/api/v1/extension/tailored-resume",
  copilotAuth,
  copilotValidate(copilot.tailoredResumeSchema),
  copilot.tailoredResume,
);
app.post(
  "/api/v1/extension/answers",
  copilotAuth,
  copilotValidate(copilot.createVaultAnswerSchema),
  copilot.createVaultAnswer,
);
app.post(
  "/api/v1/extension/audit",
  copilotAuth,
  copilotValidate(copilot.auditEventSchema),
  copilot.copilotAudit,
);
app.use(
  "/api/v1/applications",
  (await import("./routes/application.routes.js")).default,
);
app.use(
  "/api/v1/analytics",
  (await import("./routes/analytics.routes.js")).default,
);
app.use("/api/v1/search", (await import("./routes/search.routes.js")).default);
app.use("/api/v1/apikeys", (await import("./routes/apikey.routes.js")).default);
app.use("/api/v1/admin", (await import("./routes/admin.routes.js")).default);
app.use(
  "/api/v1/gamification",
  (await import("./routes/gamification.routes.js")).default,
);
app.use("/api/v1/google", (await import("./routes/google.routes.js")).default);
app.use(
  "/api/v1/answers",
  (await import("./routes/answer-vault.routes.js")).default,
);
app.use(
  "/api/v1/referrals",
  (await import("./routes/referrals.routes.js")).default,
);
// Public tracking beacons (#15): no auth - mail clients fetch these;
// the unguessable per-outreach token is the only key.
app.get(
  "/api/v1/referral-track/open/:token",
  (await import("./controllers/referral-track.controller.js")).trackOpen,
);
app.get(
  "/api/v1/referral-track/click/:token",
  (await import("./controllers/referral-track.controller.js")).trackClick,
);

// ─── 404 Handler ───────────────────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({
    success: false,
    error: { code: "NOT_FOUND", message: "Endpoint not found" },
  });
});

// ─── Global Error Handler (custom — handles Zod, Mongoose, ApiError) ──
// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use(errorHandler);

// ─── Start Server ──────────────────────────────────────────────────
let server: ReturnType<typeof app.listen> | undefined;

async function startServer(): Promise<void> {
  await connectDatabase();

  server = app.listen(config.port, () => {
    logger.info(
      {
        mode: config.nodeEnv,
        port: config.port,
        url: `http://localhost:${config.port}`,
      },
      "JobTailor server listening",
    );
  });

  // Scheduled background maintenance (stale-job deactivation & link checks)
  startStaleCleanupScheduler();
  // Scheduled email digests (#6): daily 09:00 + Mondays 09:00 per user frequency
  startEmailDigestScheduler();
  // Season rollover (#22): daily 00:05 UTC archives finished quarters (idempotent)
  startGamificationRolloverScheduler();
}

// ─── Graceful Shutdown ─────────────────────────────────────────────
let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;

  logger.info({ signal }, "Shutdown signal received, shutting down gracefully");
  try {
    await closePdfBrowser();
    server?.close();
    await disconnectDatabase();
  } catch (err) {
    logger.error({ err }, "Error during shutdown");
  } finally {
    process.exit(0);
  }
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

// In test mode the app is imported by supertest — the DB is connected by the
// test harness and no port should be bound.
if (config.nodeEnv !== "test") {
  startServer();
}

export default app;
