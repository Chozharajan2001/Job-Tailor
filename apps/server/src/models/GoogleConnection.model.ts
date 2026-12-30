import mongoose, { Schema, Types, Document } from "mongoose";

/**
 * Per-user Google OAuth connection (#23, ADR 0005).
 * Exactly one document per user (unique userId). The refresh token is
 * stored only AES-256-GCM encrypted (services/google-crypto.service.ts);
 * access tokens are minted per use and never persisted. `status` flips
 * to "disconnected" on invalid_grant (revocation / testing-mode 7-day
 * expiry) so the UI can offer a clean reconnect instead of error storms.
 */
export type GoogleConnectionStatus = "connected" | "disconnected";

export interface IGoogleConnection extends Document {
  userId: Types.ObjectId;
  provider: "google";
  /** AES-256-GCM envelope: base64(iv).base64(tag).base64(ciphertext). */
  encryptedRefreshToken: string;
  scopes: string[];
  status: GoogleConnectionStatus;
  connectedAt: Date;
  lastRefreshAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const googleConnectionSchema = new Schema<IGoogleConnection>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    provider: { type: String, enum: ["google"], default: "google" },
    encryptedRefreshToken: { type: String, required: true },
    scopes: { type: [String], default: [] },
    status: {
      type: String,
      enum: ["connected", "disconnected"],
      default: "connected",
    },
    connectedAt: { type: Date, default: Date.now },
    lastRefreshAt: { type: Date },
  },
  { timestamps: true },
);

export const GoogleConnection = mongoose.model<IGoogleConnection>(
  "GoogleConnection",
  googleConnectionSchema,
);
