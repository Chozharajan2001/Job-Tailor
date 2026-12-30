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

export async function generatePDF(
  resume: IResume,
): Promise<{ pdfUrl: string; pdfBuffer?: Buffer }> {
  // Build HTML from resume data (all user content escaped in the renderer)
  const html = buildResumeHTML(
    resume,
    resolveResumeTemplateId(resume.templateId),
  );

  const browser = await getBrowser();
  const page = await browser.newPage();

  try {
    await page.setContent(html, { waitUntil: "load" });

    const pdfBuffer = Buffer.from(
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

    // If Cloudinary is configured, upload
    if (config.cloudinary.cloudName && config.cloudinary.apiKey) {
      const cloudinaryUrl = await uploadToCloudinary(
        pdfBuffer,
        resume.versionLabel,
      );
      return { pdfUrl: cloudinaryUrl, pdfBuffer };
    }

    // Fallback: return as data URL for direct download
    const dataUrl = `data:application/pdf;base64,${pdfBuffer.toString("base64")}`;
    return { pdfUrl: dataUrl, pdfBuffer };
  } finally {
    // Always release the page so the shared browser never leaks tabs
    await page.close().catch(() => {});
  }
}

// -- Cloudinary Upload ----------------------------------------------------

export async function uploadToCloudinary(
  buffer: Buffer,
  publicId: string,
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
        format: "pdf",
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
