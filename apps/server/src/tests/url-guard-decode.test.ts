import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import dns from "node:dns";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { safeFetchBytes, safeFetchText } from "../utils/url-guard.js";

/**
 * AUD-26: decompression in url-guard must be async/streaming with a decoded
 * output cap (a small gzip must not expand unbounded on the event loop),
 * and AUD-12's binary twin safeFetchBytes must share the same pinned
 * transport. node:https + DNS are stubbed like url-guard-pinning.test.ts.
 */
const httpsStub = vi.hoisted(() => ({
  calls: [] as Array<{ url: string; options: Record<string, unknown> }>,
  respond: {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: Buffer.from("hello"),
  },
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
        const next = httpsStub.respond;
        const res = Object.assign(Readable.from([next.body]), {
          statusCode: next.statusCode,
          headers: next.headers,
        });
        setTimeout(() => cb(res), 0);
        return {
          on: () => undefined,
          setTimeout: () => undefined,
          write: () => undefined,
          end: () => undefined,
          destroy: () => undefined,
        };
      },
    },
  };
});

beforeEach(() => {
  httpsStub.calls.length = 0;
  httpsStub.respond = {
    statusCode: 200,
    headers: {},
    body: Buffer.from("hello"),
  };
  vi.spyOn(dns.promises, "lookup").mockImplementation(async (_h, opts) =>
    opts && (opts as { all?: boolean }).all
      ? [{ address: "203.0.113.10", family: 4 }]
      : { address: "203.0.113.10", family: 4 },
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("AUD-26 capped async decompression", () => {
  it("decodes a normal gzip body", async () => {
    httpsStub.respond = {
      statusCode: 200,
      headers: { "content-encoding": "gzip" },
      body: gzipSync(Buffer.from("hello gzip world")),
    };
    const result = await safeFetchText("https://victim.example/a");
    expect(result.body).toBe("hello gzip world");
  });

  it("decodes a normal brotli body", async () => {
    httpsStub.respond = {
      statusCode: 200,
      headers: { "content-encoding": "br" },
      body: brotliCompressSync(Buffer.from("hello brotli world")),
    };
    const result = await safeFetchText("https://victim.example/b");
    expect(result.body).toBe("hello brotli world");
  });

  it("rejects a gzip bomb that expands past the decoded cap (5x wire maxBytes by default)", async () => {
    const bomb = gzipSync(Buffer.alloc(11 * 1024 * 1024, 0x61));
    expect(bomb.length).toBeLessThan(1024 * 1024); // tiny on the wire
    httpsStub.respond = {
      statusCode: 200,
      headers: { "content-encoding": "gzip" },
      body: bomb,
    };
    await expect(
      safeFetchText("https://victim.example/bomb", {
        maxBytes: 1024 * 1024,
      }),
    ).rejects.toThrow(/exceeded the size limit/);
  });

  it("honours an explicit maxDecodedBytes below the wire cap", async () => {
    httpsStub.respond = {
      statusCode: 200,
      headers: { "content-encoding": "gzip" },
      body: gzipSync(Buffer.from("x".repeat(100_000))),
    };
    await expect(
      safeFetchText("https://victim.example/big", {
        maxBytes: 2 * 1024 * 1024,
        maxDecodedBytes: 1024,
      }),
    ).rejects.toThrow(/exceeded the size limit/);
  });

  it("falls back to the raw body for a corrupt gzip payload (previous behavior)", async () => {
    httpsStub.respond = {
      statusCode: 200,
      headers: { "content-encoding": "gzip" },
      body: Buffer.from("not actually gzipped"),
    };
    const result = await safeFetchText("https://victim.example/raw");
    expect(result.body).toBe("not actually gzipped");
  });
});

describe("AUD-12 safeFetchBytes (binary twin)", () => {
  it("returns identity-encoded bytes untouched", async () => {
    const bytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0xff, 0xfe]);
    httpsStub.respond = { statusCode: 200, headers: {}, body: bytes };
    const result = await safeFetchBytes("https://victim.example/master.docx");
    expect(result.body.equals(bytes)).toBe(true);
    expect(result.status).toBe(200);
  });

  it("decompresses encoded bytes under an explicit decoded cap", async () => {
    const raw = Buffer.from("PKfake-docx-bytes");
    httpsStub.respond = {
      statusCode: 200,
      headers: { "content-encoding": "gzip" },
      body: gzipSync(raw),
    };
    const result = await safeFetchBytes("https://victim.example/m.docx", {
      maxBytes: 1024,
      maxDecodedBytes: 1024,
    });
    expect(result.body.equals(raw)).toBe(true);
  });

  it("rejects encoded bytes past the explicit decoded cap", async () => {
    httpsStub.respond = {
      statusCode: 200,
      headers: { "content-encoding": "gzip" },
      body: gzipSync(Buffer.alloc(50_000, 0x62)),
    };
    await expect(
      safeFetchBytes("https://victim.example/m.docx", {
        maxBytes: 1024 * 1024,
        maxDecodedBytes: 1024,
      }),
    ).rejects.toThrow(/exceeded the size limit/);
  });
});
