import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import dns from "node:dns";

/**
 * Testing-gaps (#11) fetch failure modes not already pinned elsewhere:
 * - source-connectors.test.ts covers HTTP-throw/empty/malformed-skip and
 *   connector-timeout.test.ts covers the deadline abort.
 * NOT covered until now: non-JSON 200 bodies (SyntaxError propagation),
 * wrong-shape payloads (object instead of array), the greenhouse
 * detail-403 skip branch, fetchJobDetail errors, and safeFetchText
 * terminal states (redirect loop, non-OK throw, empty body, SPA shell,
 * request timeout). Patterns mirror connector-timeout (fetch stub) and
 * url-guard-pinning (node:https stub + pinned DNS).
 */

const httpsStub = vi.hoisted(() => ({
  calls: [] as Array<{ url: string; options: Record<string, unknown> }>,
  queue: [] as Array<{
    statusCode: number;
    headers: Record<string, string>;
    body: string;
  }>,
  respond: {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: "hello",
  },
  emitTimeout: false,
}));

vi.mock("node:https", async () => {
  const { Readable } = await import("node:stream");
  return {
    default: {
      request: (
        url: string,
        options: Record<string, unknown>,
        cb: (res: unknown) => void,
      ) => {
        httpsStub.calls.push({ url, options });
        const handlers: Record<string, (arg?: unknown) => void> = {};
        const req = {
          on: (ev: string, fn: (arg?: unknown) => void) => {
            handlers[ev] = fn;
            return req;
          },
          setTimeout: (_ms: number, fn?: () => void) => {
            if (fn) handlers.timeout = fn;
            return req;
          },
          write: () => undefined,
          end: () => {
            if (httpsStub.emitTimeout) {
              Promise.resolve().then(() => handlers.timeout?.());
              return;
            }
            const next = httpsStub.queue.shift() ?? httpsStub.respond;
            const res = Object.assign(Readable.from([next.body]), {
              statusCode: next.statusCode,
              headers: next.headers,
            });
            setTimeout(() => cb(res), 0);
          },
          destroy: (err?: Error) => {
            handlers.error?.(err);
          },
        };
        return req;
      },
    },
  };
});

const { ashbyConnector } =
  await import("../services/source-connectors/ashby.js");
const { leverConnector } =
  await import("../services/source-connectors/lever.js");
const { remoteokConnector } =
  await import("../services/source-connectors/remoteok.js");
const { greenhouseConnector, fetchJobDetail } =
  await import("../services/source-connectors/greenhouse.js");
const { safeFetchText } = await import("../utils/url-guard.js");

function jsonRes(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    headers: new Headers(),
  } as unknown as Response;
}

function nonJsonRes(status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      throw new SyntaxError(
        "Unexpected token '<', \"<html>\"... is not valid JSON",
      );
    },
    headers: new Headers(),
  } as unknown as Response;
}

function stubFetch(handler: (url: string) => Promise<Response>) {
  vi.stubGlobal("fetch", (async (input: string | URL | Request) =>
    handler(String(input))) as unknown as typeof fetch);
}

beforeEach(() => {
  httpsStub.calls.length = 0;
  httpsStub.queue.length = 0;
  httpsStub.respond = { statusCode: 200, headers: {}, body: "hello" };
  httpsStub.emitTimeout = false;
  vi.spyOn(dns.promises, "lookup").mockImplementation(async (_h, opts) =>
    opts && (opts as { all?: boolean }).all
      ? [{ address: "203.0.113.10", family: 4 }]
      : { address: "203.0.113.10", family: 4 },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("connector failure modes (#11)", () => {
  it("ashby: 403 throws with the status in the message", async () => {
    stubFetch(async () => jsonRes({}, 403));
    await expect(ashbyConnector.fetchJobs("acme")).rejects.toThrow(
      /Ashby acme: HTTP 403/,
    );
  });

  it("ashby: a 200 HTML body (non-JSON) propagates the parse failure", async () => {
    stubFetch(async () => nonJsonRes(200));
    await expect(ashbyConnector.fetchJobs("acme")).rejects.toThrow(SyntaxError);
  });

  it("ashby: missing/null jobs field resolves to an empty feed", async () => {
    stubFetch(async () => jsonRes({}));
    await expect(ashbyConnector.fetchJobs("acme")).resolves.toEqual([]);
    stubFetch(async () => jsonRes({ jobs: null }));
    await expect(ashbyConnector.fetchJobs("acme")).resolves.toEqual([]);
  });

  it("lever: a non-array 200 payload rejects instead of silently emptying", async () => {
    stubFetch(async () => jsonRes({ error: "unknown board" }));
    await expect(leverConnector.fetchJobs("acme")).rejects.toThrow(TypeError);
  });

  it("remoteok: a non-array 200 payload rejects instead of silently emptying", async () => {
    stubFetch(async () => jsonRes({ error: "feed down" }));
    await expect(remoteokConnector.fetchJobs("_")).rejects.toThrow(TypeError);
  });

  it("greenhouse: a 403 on one detail fetch skips only that job", async () => {
    stubFetch(async (url) => {
      if (url.endsWith("/jobs")) {
        return jsonRes({
          jobs: [
            { id: 1, title: "Blocked", absolute_url: "https://x/1" },
            { id: 2, title: "Good", absolute_url: "https://x/2" },
          ],
        });
      }
      if (url.endsWith("/jobs/1")) return jsonRes({}, 403);
      return jsonRes({
        id: 2,
        title: "Good",
        absolute_url: "https://x/2",
        content: "<p>Real description</p>",
      });
    });
    const jobs = await greenhouseConnector.fetchJobs("acme");
    expect(jobs).toHaveLength(1);
    expect(jobs[0].externalId).toBe("2");
  });

  it("greenhouse fetchJobDetail: HTTP error throws with token/id context", async () => {
    stubFetch(async () => jsonRes({}, 404));
    await expect(fetchJobDetail("acme", "9")).rejects.toThrow(
      /Greenhouse detail acme\/9: HTTP 404/,
    );
  });

  it("greenhouse fetchJobDetail: non-JSON body propagates the parse failure", async () => {
    stubFetch(async () => nonJsonRes(200));
    await expect(fetchJobDetail("acme", "9")).rejects.toThrow(SyntaxError);
  });
});

describe("safeFetchText terminal states (#11)", () => {
  const redirect = {
    statusCode: 302,
    headers: { location: "/loop" },
    body: "",
  };

  it("a redirect loop fails after maxRedirects instead of spinning", async () => {
    httpsStub.queue = [redirect, redirect, redirect, redirect, redirect];
    await expect(safeFetchText("https://victim.example/job/1")).rejects.toThrow(
      /Too many redirects/,
    );
    // initial request + 3 followed hops; the 4th redirect response trips it
    expect(httpsStub.calls).toHaveLength(4);
  });

  it("honours a custom maxRedirects", async () => {
    httpsStub.queue = [redirect, redirect, redirect];
    await expect(
      safeFetchText("https://victim.example/job/1", { maxRedirects: 1 }),
    ).rejects.toThrow(/Too many redirects/);
    expect(httpsStub.calls).toHaveLength(2);
  });

  it("a 403 response throws (allowNonOk off) with the status in the message", async () => {
    httpsStub.respond = { statusCode: 403, headers: {}, body: "Forbidden" };
    await expect(safeFetchText("https://victim.example/job/1")).rejects.toThrow(
      /Failed to fetch URL: .*\(403\)/,
    );
  });

  it("an empty 200 body resolves to an empty string (caller decides)", async () => {
    httpsStub.respond = { statusCode: 200, headers: {}, body: "" };
    const result = await safeFetchText("https://victim.example/job/1");
    expect(result).toMatchObject({ body: "", status: 200 });
  });

  it("an SPA shell (script-only HTML) is returned verbatim, not stripped", async () => {
    const shell =
      '<html><head><title>App</title></head><body><div id="root"></div><script src="/main.js"></script></body></html>';
    httpsStub.respond = { statusCode: 200, headers: {}, body: shell };
    const result = await safeFetchText("https://victim.example/app");
    expect(result.body).toBe(shell);
    expect(result.status).toBe(200);
  });

  it("a request timeout rejects with the timed-out error", async () => {
    httpsStub.emitTimeout = true;
    await expect(
      safeFetchText("https://victim.example/slow", { timeoutMs: 50 }),
    ).rejects.toThrow(/timed out after 50ms/);
  });
});
