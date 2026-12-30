import { describe, it, expect, beforeEach, vi } from "vitest";

vi.hoisted(() => {
  process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = "aa".repeat(32);
  process.env.JWT_SECRET = "bb".repeat(32);
  process.env.GOOGLE_CLIENT_ID = "test-client-id";
  process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";
});

const fakeDrive = vi.hoisted(() => ({
  exportError: null as { status: number } | null,
  exportCalls: [] as Array<{ fileId: string; mimeType: string }>,
  createCalls: [] as Array<{ name: string; mimeType: string }>,
  updateCalls: 0,
}));

vi.mock("googleapis", () => {
  const files = {
    export: async (params: { fileId: string; mimeType: string }) => {
      fakeDrive.exportCalls.push(params);
      if (fakeDrive.exportError) {
        const err = new Error("drive error") as Error & {
          response?: { status: number };
        };
        err.response = { status: fakeDrive.exportError.status };
        throw err;
      }
      return { data: new Uint8Array([1, 2, 3]).buffer };
    },
    create: async (params: {
      requestBody: { name: string; mimeType: string };
      media: { mimeType: string; body: unknown };
    }) => {
      fakeDrive.createCalls.push({
        name: params.requestBody.name,
        mimeType: params.requestBody.mimeType,
      });
      return {
        data: {
          id: "gdoc-123",
          webViewLink: "https://docs.google.com/document/d/gdoc-123",
          name: params.requestBody.name,
        },
      };
    },
    update: async () => {
      fakeDrive.updateCalls += 1;
      return { data: {} };
    },
  };
  return {
    google: {
      auth: { OAuth2: class {} },
      drive: () => ({ files }),
    },
  };
});

import {
  createDocFromDocx,
  exportFileAsDocx,
  GoogleDriveError,
  DOCX_MIME,
} from "../services/google-drive.service.js";
import type { GoogleOAuth2Client } from "../services/google-connection.service.js";

const fakeClient = {} as GoogleOAuth2Client;

describe("google drive service (#23)", () => {
  beforeEach(() => {
    fakeDrive.exportError = null;
    fakeDrive.exportCalls = [];
    fakeDrive.createCalls = [];
    fakeDrive.updateCalls = 0;
  });

  it("exports a picked file as DOCX (read-only operation)", async () => {
    const buf = await exportFileAsDocx(fakeClient, "picked-file-id");
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(fakeDrive.exportCalls).toEqual([
      { fileId: "picked-file-id", mimeType: DOCX_MIME },
    ]);
    expect(fakeDrive.updateCalls).toBe(0);
  });

  it("maps 404/403 drive errors to actionable Picker guidance", async () => {
    fakeDrive.exportError = { status: 404 };
    await expect(exportFileAsDocx(fakeClient, "x")).rejects.toThrow(
      /not found.*Picker/i,
    );
    fakeDrive.exportError = { status: 403 };
    await expect(exportFileAsDocx(fakeClient, "x")).rejects.toThrow(
      /denied access.*Picker/i,
    );
    await expect(exportFileAsDocx(fakeClient, "x")).rejects.toBeInstanceOf(
      GoogleDriveError,
    );
  });

  it("creates a NEW Google Doc from DOCX bytes and returns its link", async () => {
    const created = await createDocFromDocx(
      fakeClient,
      Buffer.from("fake-docx-bytes"),
      "My Resume_v2",
    );
    expect(created.id).toBe("gdoc-123");
    expect(created.webViewLink).toContain("gdoc-123");
    expect(fakeDrive.createCalls).toEqual([
      {
        name: "My Resume_v2",
        mimeType: "application/vnd.google-apps.document",
      },
    ]);
    // Export path must never write back to an existing file.
    expect(fakeDrive.updateCalls).toBe(0);
  });
});
