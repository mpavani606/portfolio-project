import { model, Schema, Types, type HydratedDocument } from "mongoose";

export type PassportVisibility = "public" | "unlisted" | "private";
export type CredentialVerificationStatus =
  | "issuer_verified"
  | "link_provided"
  | "owner_entered"
  | "unverified"
  | "expired"
  | "revoked";

export interface PassportSectionVisibility {
  profile: boolean;
  certificates: boolean;
  skills: boolean;
  techStack: boolean;
  projects: boolean;
  learning: boolean;
  codingProfiles: boolean;
  github: boolean;
}

export interface Passport {
  tenantId: Types.ObjectId;
  publicId: string;
  visibility: PassportVisibility;
  sectionVisibility: PassportSectionVisibility;
  disabledAt?: Date;
  issuedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface Credential {
  tenantId: Types.ObjectId;
  publicId: string;
  achievementId?: Types.ObjectId | null;
  title: string;
  issuer: string;
  credentialId?: string;
  verificationUrl?: string;
  issuedAt?: Date;
  expiresAt?: Date;
  revokedAt?: Date;
  verificationStatus: CredentialVerificationStatus;
  verifiedAt?: Date;
  verificationSource?: string;
  evidenceNote?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type PassportDocument = HydratedDocument<Passport>;
export type CredentialDocument = HydratedDocument<Credential>;

const sectionVisibilitySchema = new Schema<PassportSectionVisibility>(
  {
    profile: { type: Boolean, default: false },
    certificates: { type: Boolean, default: false },
    skills: { type: Boolean, default: false },
    techStack: { type: Boolean, default: false },
    projects: { type: Boolean, default: false },
    learning: { type: Boolean, default: false },
    codingProfiles: { type: Boolean, default: false },
    github: { type: Boolean, default: false },
  },
  { _id: false },
);

const passportSchema = new Schema<Passport>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    publicId: { type: String, required: true, unique: true, minlength: 24, maxlength: 64 },
    visibility: {
      type: String,
      enum: ["public", "unlisted", "private"],
      default: "private",
      required: true,
    },
    sectionVisibility: { type: sectionVisibilitySchema, default: () => ({}) },
    disabledAt: { type: Date },
    issuedAt: { type: Date, required: true, default: Date.now, immutable: true },
  },
  { timestamps: true },
);
passportSchema.index({ tenantId: 1 }, { unique: true });

const credentialSchema = new Schema<Credential>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    publicId: { type: String, required: true, unique: true, immutable: true, minlength: 24, maxlength: 64 },
    achievementId: { type: Schema.Types.ObjectId, ref: "Achievement", default: null },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    issuer: { type: String, required: true, trim: true, maxlength: 160 },
    credentialId: { type: String, trim: true, maxlength: 160 },
    verificationUrl: { type: String, maxlength: 2048 },
    issuedAt: { type: Date },
    expiresAt: { type: Date },
    revokedAt: { type: Date },
    verificationStatus: {
      type: String,
      enum: ["issuer_verified", "link_provided", "owner_entered", "unverified", "expired", "revoked"],
      default: "owner_entered",
      required: true,
    },
    verifiedAt: { type: Date },
    verificationSource: { type: String, maxlength: 160 },
    evidenceNote: { type: String, maxlength: 4000 },
  },
  { timestamps: true },
);
credentialSchema.index({ tenantId: 1, createdAt: -1 });
credentialSchema.index({ tenantId: 1, achievementId: 1 });

export const PassportModel = model<Passport>("Passport", passportSchema);
export const CredentialModel = model<Credential>("Credential", credentialSchema);
