/**
 * E2E teardown (#11): stop the API child spawned by global-setup and
 * the in-memory Mongo. Handles are stashed on globalThis by setup.
 */
import type { ChildProcess } from "node:child_process";

interface Harness {
  mongo: { stop: () => Promise<unknown> };
  process: ChildProcess;
}

async function globalTeardown(): Promise<void> {
  const harness = (globalThis as Record<string, unknown>).__e2eHarness as
    | Harness
    | undefined;
  if (!harness) return;
  const child = harness.process;
  await new Promise<void>((resolve) => {
    child.once("exit", () => resolve());
    child.kill("SIGTERM");
    setTimeout(() => {
      child.kill("SIGKILL");
      resolve();
    }, 5_000).unref?.();
  });
  await harness.mongo.stop().catch(() => {});
}

export default globalTeardown;
