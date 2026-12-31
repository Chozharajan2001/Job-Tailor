import {
  ReferralContact,
  type IReferralContact,
} from "../models/ReferralContact.model.js";

/**
 * Referral contact pool (#15 JobPilot): manual entry, pasted LinkedIn
 * profile URLs (the manual profile-import path - no scraping), and
 * LinkedIn connections CSV exports. Imports dedupe per user by email
 * or LinkedIn URL so re-exporting the CSV never duplicates contacts.
 */
export class ContactNotFoundError extends Error {
  readonly code = "CONTACT_NOT_FOUND";
  constructor() {
    super("Referral contact not found.");
    this.name = "ContactNotFoundError";
  }
}

/** Minimal RFC-4180-style CSV parser (quoted fields, escaped quotes). */
export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const pushField = () => {
    row.push(field);
    field = "";
  };
  const pushRow = () => {
    pushField();
    if (row.length > 1 || row[0] !== "") rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      pushField();
    } else if (ch === "\n") {
      pushRow();
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  if (field !== "" || row.length > 0) pushRow();
  return rows;
}

export interface ParsedContactRow {
  firstName: string;
  lastName?: string;
  email?: string;
  linkedinUrl?: string;
  company?: string;
  title?: string;
}

const HEADER_ALIASES: Record<string, keyof ParsedContactRow> = {
  "first name": "firstName",
  firstname: "firstName",
  "last name": "lastName",
  lastname: "lastName",
  email: "email",
  "email address": "email",
  url: "linkedinUrl",
  "linkedin url": "linkedinUrl",
  "profile url": "linkedinUrl",
  company: "company",
  position: "title",
  title: "title",
  "current title": "title",
};

/**
 * Parse a LinkedIn connections CSV export (or any CSV with similar
 * headers). Rows without a first name (and without email/URL identity)
 * are skipped - malformed rows never abort the whole import.
 */
export function parseLinkedInConnectionsCsv(text: string): ParsedContactRow[] {
  const rows = parseCsvRows(text);
  if (rows.length === 0) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase());
  // AUD-10: keep each mapped header's original column index.
  // Filtering unmapped headers away first (and then indexing rows
  // by the compacted position) shifts every column after an
  // unmapped header (e.g. Notes / Connected On) onto the wrong
  // field - notes would import as the email address.
  const columnMap: Array<{ key: keyof ParsedContactRow; index: number }> = [];
  header.forEach((h, index) => {
    const key = HEADER_ALIASES[h];
    if (key) columnMap.push({ key, index });
  });
  const contacts: ParsedContactRow[] = [];
  for (const row of rows.slice(1)) {
    const contact: ParsedContactRow = { firstName: "" };
    columnMap.forEach(({ key, index }) => {
      const value = (row[index] ?? "").trim();
      if (value) (contact as unknown as Record<string, string>)[key] = value;
    });
    if (!contact.firstName && !contact.email && !contact.linkedinUrl) continue;
    if (!contact.firstName)
      contact.firstName = contact.email?.split("@")[0] ?? "Unknown";
    contacts.push(contact);
  }
  return contacts;
}

function dedupeKey(c: { email?: string; linkedinUrl?: string }): string | null {
  if (c.email) return `email:${c.email.trim().toLowerCase()}`;
  if (c.linkedinUrl)
    return `url:${c.linkedinUrl.trim().toLowerCase().replace(/\/+$/, "")}`;
  return null;
}

export interface ImportContactsResult {
  created: number;
  skippedDuplicates: number;
  skippedInvalid: number;
  contacts: IReferralContact[];
}

export async function importContacts(
  userId: string,
  rows: ParsedContactRow[],
): Promise<ImportContactsResult> {
  const existing = await ReferralContact.find({ userId }).lean().exec();
  const seen = new Set(
    existing.map((c) => dedupeKey(c)).filter((k): k is string => Boolean(k)),
  );
  const created: IReferralContact[] = [];
  let skippedDuplicates = 0;
  let skippedInvalid = 0;
  for (const row of rows) {
    if (!row.firstName?.trim()) {
      skippedInvalid += 1;
      continue;
    }
    const key = dedupeKey(row);
    if (key && seen.has(key)) {
      skippedDuplicates += 1;
      continue;
    }
    if (key) seen.add(key);
    created.push(
      await ReferralContact.create({
        userId,
        firstName: row.firstName.trim(),
        lastName: row.lastName?.trim() || undefined,
        email: row.email?.trim().toLowerCase() || undefined,
        linkedinUrl: row.linkedinUrl?.trim() || undefined,
        company: row.company?.trim() || undefined,
        title: row.title?.trim() || undefined,
        source: "linkedin-csv",
      }),
    );
  }
  return {
    created: created.length,
    skippedDuplicates,
    skippedInvalid,
    contacts: created,
  };
}

export interface ManualContactInput {
  firstName: string;
  lastName?: string;
  email?: string;
  linkedinUrl?: string;
  company?: string;
  title?: string;
  notes?: string;
}

export async function createContact(
  userId: string,
  input: ManualContactInput,
): Promise<IReferralContact> {
  return ReferralContact.create({
    userId,
    firstName: input.firstName.trim(),
    lastName: input.lastName?.trim() || undefined,
    email: input.email?.trim().toLowerCase() || undefined,
    linkedinUrl: input.linkedinUrl?.trim() || undefined,
    company: input.company?.trim() || undefined,
    title: input.title?.trim() || undefined,
    notes: input.notes?.trim() || undefined,
    source: "manual",
  });
}

export async function listContacts(
  userId: string,
): Promise<IReferralContact[]> {
  const contacts = await ReferralContact.find({ userId })
    .sort({ createdAt: -1 })
    .lean()
    .exec();
  return contacts as unknown as IReferralContact[];
}

export async function getContact(
  userId: string,
  contactId: string,
): Promise<IReferralContact> {
  const contact = await ReferralContact.findOne({
    _id: contactId,
    userId,
  }).exec();
  if (!contact) throw new ContactNotFoundError();
  return contact;
}

export async function deleteContact(
  userId: string,
  contactId: string,
): Promise<void> {
  const res = await ReferralContact.deleteOne({
    _id: contactId,
    userId,
  }).exec();
  if (res.deletedCount === 0) throw new ContactNotFoundError();
}
