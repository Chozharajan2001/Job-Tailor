import { Profile, IProfile } from "../models/Profile.model.js";
import { ApiError } from "../middleware/error-handler.js";
import {
  parseResumeText,
  type ParsedProfile,
} from "./resume-parser.service.js";
import { PDFParse } from "pdf-parse";
import fs from "fs";

/**
 * Get or create a user's master profile.
 * Every user should have exactly one profile — created on first access.
 * Uses an atomic upsert so parallel first-access calls cannot race into
 * two Profile documents (userId is unique).
 */
export async function getOrCreateProfile(userId: string): Promise<IProfile> {
  const profile = await Profile.findOneAndUpdate(
    { userId },
    {
      $setOnInsert: {
        userId,
        summary: "",
        skills: [],
        experience: [],
        projects: [],
        education: [],
        certifications: [],
        links: {},
      },
    },
    { returnDocument: "after", upsert: true, runValidators: true },
  )
    .lean<IProfile>()
    .exec();

  if (!profile) {
    throw new ApiError(
      500,
      "PROFILE_CREATE_FAILED",
      "Could not create profile.",
    );
  }

  return profile;
}

/**
 * Get full profile with all nested data.
 */
export async function getFullProfile(userId: string): Promise<IProfile | null> {
  return Profile.findOne({ userId }).lean<IProfile>().exec();
}

/**
 * Update entire profile (full replace).
 */
export async function updateProfile(
  userId: string,
  updates: Record<string, unknown>,
): Promise<IProfile> {
  const profile = await Profile.findOneAndUpdate(
    { userId },
    { ...updates },
    { returnDocument: "after", runValidators: true },
  )
    .lean<IProfile>()
    .exec();

  if (!profile) {
    throw new ApiError(
      404,
      "PROFILE_NOT_FOUND",
      "Master profile not found. Create one first.",
    );
  }

  return profile;
}

// ─── Skill CRUD ───────────────────────────────────────────────

export async function addSkill(
  userId: string,
  skillData: Record<string, unknown>,
): Promise<IProfile> {
  const profile = await Profile.findOneAndUpdate(
    { userId },
    { $push: { skills: skillData } },
    { returnDocument: "after", runValidators: true },
  )
    .lean<IProfile>()
    .exec();

  if (!profile)
    throw new ApiError(404, "PROFILE_NOT_FOUND", "Master profile not found.");

  return profile;
}

export async function updateSkill(
  userId: string,
  skillId: string,
  updates: Record<string, unknown>,
): Promise<IProfile | null> {
  const setObj = Object.fromEntries(
    Object.entries(updates)
      .filter(([_, v]) => v !== undefined)
      .map(([k, v]) => [`skills.$.${k}`, v]),
  );
  const result = await Profile.findOneAndUpdate(
    { userId, "skills._id": skillId },
    { $set: setObj },
    { returnDocument: "after" },
  )
    .lean<IProfile>()
    .exec();

  return result;
}

export async function deleteSkill(
  userId: string,
  skillId: string,
): Promise<IProfile> {
  const profile = await Profile.findOneAndUpdate(
    { userId },
    { $pull: { skills: { _id: skillId } } },
    { returnDocument: "after" },
  )
    .lean<IProfile>()
    .exec();

  if (!profile)
    throw new ApiError(404, "PROFILE_NOT_FOUND", "Master profile not found.");

  return profile;
}

// ─── Experience CRUD ──────────────────────────────────────────

export async function addExperience(
  userId: string,
  expData: Record<string, unknown>,
): Promise<IProfile> {
  const profile = await Profile.findOneAndUpdate(
    { userId },
    { $push: { experience: expData } },
    { returnDocument: "after", runValidators: true },
  )
    .lean<IProfile>()
    .exec();

  if (!profile)
    throw new ApiError(404, "PROFILE_NOT_FOUND", "Master profile not found.");

  return profile;
}

export async function updateExperience(
  userId: string,
  expId: string,
  updates: Record<string, unknown>,
): Promise<IProfile | null> {
  const setObj = Object.fromEntries(
    Object.entries(updates)
      .filter(([_, v]) => v !== undefined)
      .map(([k, v]) => [`experience.$.${k}`, v]),
  );
  const result = await Profile.findOneAndUpdate(
    { userId, "experience._id": expId },
    { $set: setObj },
    { returnDocument: "after", runValidators: true },
  )
    .lean<IProfile>()
    .exec();

  return result;
}

export async function deleteExperience(
  userId: string,
  expId: string,
): Promise<IProfile> {
  const profile = await Profile.findOneAndUpdate(
    { userId },
    { $pull: { experience: { _id: expId } } },
    { returnDocument: "after" },
  )
    .lean<IProfile>()
    .exec();

  if (!profile)
    throw new ApiError(404, "PROFILE_NOT_FOUND", "Master profile not found.");

  return profile;
}

// ─── Project CRUD ─────────────────────────────────────────────

export async function addProject(
  userId: string,
  projectData: Record<string, unknown>,
): Promise<IProfile> {
  const profile = await Profile.findOneAndUpdate(
    { userId },
    { $push: { projects: projectData } },
    { returnDocument: "after", runValidators: true },
  )
    .lean<IProfile>()
    .exec();

  if (!profile)
    throw new ApiError(404, "PROFILE_NOT_FOUND", "Master profile not found.");

  return profile;
}

export async function updateProject(
  userId: string,
  projectId: string,
  updates: Record<string, unknown>,
): Promise<IProfile | null> {
  const setObj = Object.fromEntries(
    Object.entries(updates)
      .filter(([_, v]) => v !== undefined)
      .map(([k, v]) => [`projects.$.${k}`, v]),
  );
  const result = await Profile.findOneAndUpdate(
    { userId, "projects._id": projectId },
    { $set: setObj },
    { returnDocument: "after", runValidators: true },
  )
    .lean<IProfile>()
    .exec();

  return result;
}

export async function deleteProject(
  userId: string,
  projectId: string,
): Promise<IProfile> {
  const profile = await Profile.findOneAndUpdate(
    { userId },
    { $pull: { projects: { _id: projectId } } },
    { returnDocument: "after" },
  )
    .lean<IProfile>()
    .exec();

  if (!profile)
    throw new ApiError(404, "PROFILE_NOT_FOUND", "Master profile not found.");

  return profile;
}

/**
 * Persist parser output onto the user's profile (shared by the PDF and
 * DOCX upload paths - #17). Returns the updated profile document.
 */
export async function upsertProfileFromParsed(
  userId: string,
  parsedData: ParsedProfile,
): Promise<IProfile> {
  const profile = await Profile.findOneAndUpdate(
    { userId },
    {
      summary: parsedData.summary || "",
      skills: parsedData.skills || [],
      experience: parsedData.experience || [],
      projects: parsedData.projects || [],
      education: parsedData.education || [],
      certifications: parsedData.certifications || [],
      links: parsedData.links || {},
    },
    { returnDocument: "after", upsert: true, runValidators: true },
  )
    .lean<IProfile>()
    .exec();

  if (!profile) {
    throw new ApiError(
      500,
      "PROFILE_UPDATE_FAILED",
      "Failed to update profile.",
    );
  }
  return profile;
}

/**
 * Upload a PDF resume, extract text, call AI parser, and populate the profile.
 */
export async function uploadAndPopulateProfile(
  userId: string,
  file: Express.Multer.File,
): Promise<IProfile> {
  // AUD-29: the multer temp file and the pdf.js parser must be
  // released on every path - success, empty text, extraction
  // failure, AI-parse failure, and profile-write failure alike.
  // Cleanup lives here (service level) so the controller never has
  // to know about temp files, and cleanup errors must never mask
  // the real result/error, hence the swallowed rejections.
  let parser: PDFParse | undefined;
  try {
    const dataBuffer = fs.readFileSync(file.path);
    parser = new PDFParse({ data: dataBuffer });
    const textResult = await parser.getText();
    const rawText = textResult.text;

    if (!rawText || !rawText.trim()) {
      throw new ApiError(
        400,
        "PDF_EMPTY",
        "Could not extract text from the PDF file. Ensure the PDF is not a scanned image.",
      );
    }
    const parsedData = await parseResumeText(rawText);

    const profile = await upsertProfileFromParsed(userId, parsedData);

    if (!profile) {
      throw new ApiError(
        500,
        "PROFILE_UPDATE_FAILED",
        "Failed to update profile.",
      );
    }

    return profile;
  } finally {
    if (parser) {
      await parser.destroy().catch(() => {});
    }
    await fs.promises.unlink(file.path).catch(() => {});
  }
}

// ─── Education CRUD ───────────────────────────────────────────

export async function addEducation(
  userId: string,
  eduData: Record<string, unknown>,
): Promise<IProfile> {
  const profile = await Profile.findOneAndUpdate(
    { userId },
    { $push: { education: eduData } },
    { returnDocument: "after", runValidators: true },
  )
    .lean<IProfile>()
    .exec();

  if (!profile)
    throw new ApiError(404, "PROFILE_NOT_FOUND", "Master profile not found.");

  return profile;
}

export async function updateEducation(
  userId: string,
  eduId: string,
  updates: Record<string, unknown>,
): Promise<IProfile | null> {
  const setObj = Object.fromEntries(
    Object.entries(updates)
      .filter(([_, v]) => v !== undefined)
      .map(([k, v]) => [`education.$.${k}`, v]),
  );
  const result = await Profile.findOneAndUpdate(
    { userId, "education._id": eduId },
    { $set: setObj },
    { returnDocument: "after", runValidators: true },
  )
    .lean<IProfile>()
    .exec();

  return result;
}

export async function deleteEducation(
  userId: string,
  eduId: string,
): Promise<IProfile> {
  const profile = await Profile.findOneAndUpdate(
    { userId },
    { $pull: { education: { _id: eduId } } },
    { returnDocument: "after" },
  )
    .lean<IProfile>()
    .exec();

  if (!profile)
    throw new ApiError(404, "PROFILE_NOT_FOUND", "Master profile not found.");

  return profile;
}

// ─── Certification CRUD ───────────────────────────────────────

export async function addCertification(
  userId: string,
  certData: Record<string, unknown>,
): Promise<IProfile> {
  const profile = await Profile.findOneAndUpdate(
    { userId },
    { $push: { certifications: certData } },
    { returnDocument: "after", runValidators: true },
  )
    .lean<IProfile>()
    .exec();

  if (!profile)
    throw new ApiError(404, "PROFILE_NOT_FOUND", "Master profile not found.");

  return profile;
}

export async function updateCertification(
  userId: string,
  certId: string,
  updates: Record<string, unknown>,
): Promise<IProfile | null> {
  const setObj = Object.fromEntries(
    Object.entries(updates)
      .filter(([_, v]) => v !== undefined)
      .map(([k, v]) => [`certifications.$.${k}`, v]),
  );
  const result = await Profile.findOneAndUpdate(
    { userId, "certifications._id": certId },
    { $set: setObj },
    { returnDocument: "after", runValidators: true },
  )
    .lean<IProfile>()
    .exec();

  return result;
}

export async function deleteCertification(
  userId: string,
  certId: string,
): Promise<IProfile> {
  const profile = await Profile.findOneAndUpdate(
    { userId },
    { $pull: { certifications: { _id: certId } } },
    { returnDocument: "after" },
  )
    .lean<IProfile>()
    .exec();

  if (!profile)
    throw new ApiError(404, "PROFILE_NOT_FOUND", "Master profile not found.");

  return profile;
}
