import mongoose, { Schema, Document } from "mongoose";

/**
 * Single-use consumed-state ledger for Google OAuth connect flows
 * (AUD-33). `exchangeCode` atomically inserts the SHA-256 hash of the
 * state's nonce here before redeeming the auth code; the unique index
 * makes a replayed callback (same signed state) fail even though its
 * signature is still unexpired. Rows carry the state's own expiry and
 * are removed by the TTL index at that point (states live 10 minutes),
 * so this collection stays tiny. Only the nonce HASH is stored - a DB
 * leak does not yield a usable state. `userId` is a plain string (the
 * state payload's uid) rather than an ObjectId ref: consumption must
 * not fail on id-format grounds before the uid equality check.
 */
export type GoogleOAuthStateFeature = "drive" | "gmail";

export interface IGoogleOAuthState extends Document {
  nonceHash: string;
  userId: string;
  feature: GoogleOAuthStateFeature;
  expiresAt: Date;
  createdAt: Date;
}

const googleOAuthStateSchema = new Schema<IGoogleOAuthState>(
  {
    nonceHash: { type: String, required: true, unique: true },
    userId: { type: String, required: true },
    feature: {
      type: String,
      enum: ["drive", "gmail"],
      required: true,
    },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

googleOAuthStateSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const GoogleOAuthState = mongoose.model<IGoogleOAuthState>(
  "GoogleOAuthState",
  googleOAuthStateSchema,
);
