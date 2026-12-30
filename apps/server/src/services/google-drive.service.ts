import { Readable } from "stream";
import { google } from "googleapis";
import type { GoogleOAuth2Client } from "./google-connection.service.js";

/**
 * Drive file operations for #23 under the drive.file scope (ADR 0005).
 *
 * Import reads only files the user picked/shared with the app via the
 * Google Picker grant; export always creates a brand-new file. There
 * is deliberately no update/write path for a picked original - the
 * "original Doc never mutated" invariant is enforced here as well as
 * by the scope itself.
 */
export const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const GOOGLE_DOC_MIME = "application/vnd.google-apps.document";

export class GoogleDriveError extends Error {
  readonly code = "GOOGLE_DRIVE_ERROR";
  constructor(message: string) {
    super(message);
    this.name = "GoogleDriveError";
  }
}

function toDriveError(err: unknown, fallback: string): GoogleDriveError {
  const e = err as {
    message?: string;
    code?: string | number;
    response?: { status?: number; data?: { error?: { message?: string } } };
  } | null;
  const status =
    e?.response?.status ?? (typeof e?.code === "number" ? e.code : undefined);
  if (status === 404) {
    return new GoogleDriveError(
      "Google file not found. Pick the file again with the Google Picker.",
    );
  }
  if (status === 403) {
    return new GoogleDriveError(
      "Google Drive denied access to that file. Pick it with the Google Picker so the app is granted access.",
    );
  }
  return new GoogleDriveError(fallback);
}

/** Export a picked file (typically a Google Doc) as DOCX bytes. Read-only. */
export async function exportFileAsDocx(
  client: GoogleOAuth2Client,
  fileId: string,
): Promise<Buffer> {
  const drive = google.drive({ version: "v3", auth: client });
  try {
    const res = await drive.files.export(
      { fileId, mimeType: DOCX_MIME },
      { responseType: "arraybuffer" },
    );
    const data = res.data as ArrayBuffer | Uint8Array | string;
    if (data instanceof ArrayBuffer) return Buffer.from(data);
    if (data instanceof Uint8Array) return Buffer.from(data);
    return Buffer.from(String(data), "binary");
  } catch (err) {
    throw toDriveError(
      err,
      "Could not export that Google file. Try picking it again.",
    );
  }
}

export interface CreatedGoogleDoc {
  id: string;
  webViewLink: string | null;
  name: string | null;
}

/**
 * Create a NEW Google Doc from tailored DOCX bytes (Drive conversion).
 * Never targets an existing file id.
 */
export async function createDocFromDocx(
  client: GoogleOAuth2Client,
  buffer: Buffer,
  name: string,
): Promise<CreatedGoogleDoc> {
  const drive = google.drive({ version: "v3", auth: client });
  try {
    const res = await drive.files.create({
      requestBody: { name, mimeType: GOOGLE_DOC_MIME },
      media: { mimeType: DOCX_MIME, body: Readable.from(buffer) },
      fields: "id,webViewLink,name",
    });
    if (!res.data.id) {
      throw new GoogleDriveError("Google Drive did not return a file id.");
    }
    return {
      id: res.data.id,
      webViewLink: res.data.webViewLink ?? null,
      name: res.data.name ?? null,
    };
  } catch (err) {
    if (err instanceof GoogleDriveError) throw err;
    throw toDriveError(
      err,
      "Could not create the Google Doc copy. Please try again.",
    );
  }
}
