/**
 * PDF Generator Service - Converts tailored resume HTML to PDF using Puppeteer.
 *
 * Flow:
 * 1. Takes tailored resume data (from Resume model)
 * 2. Renders it via resume-templates.ts into the resume's stored template
 *    (all fields HTML-escaped there)
 * 3. Uses a shared Puppeteer browser (singleton) to generate the PDF buffer
 * 4. Uploads to Cloudinary when configured, else returns a data URL
 */

import type { Browser } from "puppeteer";
import type { IResume } from "../models/Resume.model.js";
import { config } from "../config/index.js";
import { v2 as cloudinary } from "cloudinary";
import {
  buildResumeHTML,
  buildCoverLetterHTML,
  resolveResumeTemplateId,
} from "./resume-templates.js";

// -- Shared Browser -------------------------------------------------------

let browserPromise: Promise<Browser> | null = null;

/**
 * Lazily launch (and cache) a single Chromium instance for the process.
 * Relaunches automatically if the previous instance disconnected.
 */
async function getBrowser(): Promise<Browser> {
  if (browserPromise) {
    const existing = await browserPromise.catch(() => null);
    if (existing && existing.connected) return existing;
    browserPromise = null;
  }

  const puppeteer = await import("puppeteer");
  browserPromise = puppeteer.default.launch({
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
    ],
  });
  return browserPromise;
}

/**
 * Graceful shutdown hook - call on SIGTERM/SIGINT.
 */
export async function closePdfBrowser(): Promise<void> {
  if (!browserPromise) return;
  const browser = await browserPromise.catch(() => null);
  browserPromise = null;
  if (browser) await browser.close().catch(() => {});
}

// -- PDF Generation -------------------------------------------------------

async function htmlToPdfBuffer(html: string): Promise<Buffer> {
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.setContent(html, { waitUntil: "load" });
    return Buffer.from(
      await page.pdf({
        format: "A4",
        printBackground: true,
        margin: {
          top: "0.5in",
          bottom: "0.5in",
          left: "0.65in",
          right: "0.65in",
        },
        preferCSSPageSize: false,
        displayHeaderFooter: false,
      }),
    );
  } finally {
    // Always release the page so the shared browser never leaks tabs
    await page.close().catch(() => {});
  }
}

async function uploadOrDataUrl(
  pdfBuffer: Buffer,
  uploadLabel: string,
): Promise<{ pdfUrl: string; pdfBuffer: Buffer }> {
  if (config.cloudinary.cloudName && config.cloudinary.apiKey) {
    const cloudinaryUrl = await uploadToCloudinary(pdfBuffer, uploadLabel);
    return { pdfUrl: cloudinaryUrl, pdfBuffer };
  }
  const dataUrl = `data:application/pdf;base64,${pdfBuffer.toString("base64")}`;
  return { pdfUrl: dataUrl, pdfBuffer };
}

/**
 * Render + rasterize only (no Cloudinary upload) - used by the
 * parsability check (#9), which needs the raw bytes a download would
 * produce without the upload side effect.
 */
export async function generateResumePdfBuffer(
  resume: IResume,
): Promise<Buffer> {
  // Build HTML from resume data (all user content escaped in the renderer)
  const html = buildResumeHTML(
    resume,
    resolveResumeTemplateId(resume.templateId),
  );
  return htmlToPdfBuffer(html);
}

export async function generatePDF(
  resume: IResume,
): Promise<{ pdfUrl: string; pdfBuffer?: Buffer }> {
  const pdfBuffer = await generateResumePdfBuffer(resume);
  return uploadOrDataUrl(pdfBuffer, resume.versionLabel);
}

/**
 * Render a cover letter (#5) to PDF through the same #4 template family.
 * Template choice is the linked resume's stored template (default classic).
 */
export async function generateCoverLetterPDF(
  letter: string,
  templateId: unknown,
  meta: { companyName?: string; jobTitle?: string },
  uploadLabel: string,
): Promise<{ pdfUrl: string; pdfBuffer?: Buffer }> {
  const html = buildCoverLetterHTML(letter, templateId, meta);
  const pdfBuffer = await htmlToPdfBuffer(html);
  return uploadOrDataUrl(pdfBuffer, uploadLabel);
}
// -- Cloudinary Upload ----------------------------------------------------

export async function uploadToCloudinary(
  buffer: Buffer,
  publicId: string,
  format: string = "pdf",
): Promise<string> {
  cloudinary.config({
    cloud_name: config.cloudinary.cloudName,
    api_key: config.cloudinary.apiKey,
    api_secret: config.cloudinary.apiSecret,
  });

  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: config.cloudinary.folder,
        resource_type: "raw",
        public_id: `${publicId}_${Date.now()}`,
        format,
        type: "upload",
      },
      (
        error: Error | undefined,
        result: { secure_url: string } | undefined,
      ) => {
        if (error) reject(error);
        else if (result) resolve(result.secure_url);
        else reject(new Error("Cloudinary upload returned no result"));
      },
    );

    uploadStream.end(buffer);
  });
}
