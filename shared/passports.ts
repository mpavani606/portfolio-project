import { z } from "zod";
import { publicSlugParamsSchema } from "./portfolio.js";

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid resource identifier");
const publicIdSchema = z.string().min(16).max(64).regex(/^[A-Za-z0-9_-]+$/);
const instantSchema = z.string().datetime({ offset: true }).transform((value) => new Date(value));
const httpUrlSchema = z.string().trim().url().max(2048).refine((value) => {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}, "URL must use HTTP or HTTPS");

export const passportSectionNames = [
  "profile",
  "certificates",
  "skills",
  "techStack",
  "projects",
  "learning",
  "codingProfiles",
  "github",
] as const;

export const passportParamsSchema = z.object({ publicId: publicIdSchema });
export const credentialPublicParamsSchema = z.object({ credentialPublicId: publicIdSchema });
export const credentialIdParamsSchema = z.object({ id: objectIdSchema });
export const passportPublicParamsSchema = publicSlugParamsSchema;

export const passportInputSchema = z.object({
  visibility: z.enum(["public", "unlisted", "private"]),
  sectionVisibility: z.object({
    profile: z.boolean(),
    certificates: z.boolean(),
    skills: z.boolean(),
    techStack: z.boolean(),
    projects: z.boolean(),
    learning: z.boolean(),
    codingProfiles: z.boolean(),
    github: z.boolean(),
  }).strict(),
}).strict();

const credentialFields = {
  achievementId: objectIdSchema.nullable().optional(),
  title: z.string().trim().min(1).max(160),
  issuer: z.string().trim().min(1).max(160),
  credentialId: z.string().trim().max(160).optional(),
  verificationUrl: httpUrlSchema.nullable().optional(),
  issuedAt: instantSchema.nullable().optional(),
  expiresAt: instantSchema.nullable().optional(),
  verificationStatus: z.enum(["link_provided", "owner_entered", "unverified"]).optional(),
  evidenceNote: z.string().max(4000).optional(),
};

function validCredentialDates(
  value: { issuedAt?: Date | null; expiresAt?: Date | null },
  context: z.RefinementCtx,
): void {
  if (value.issuedAt && value.expiresAt && value.expiresAt < value.issuedAt) {
    context.addIssue({ code: "custom", path: ["expiresAt"], message: "Expiry cannot precede issue date" });
  }
}

export const credentialInputSchema = z.object(credentialFields).strict()
  .superRefine(validCredentialDates);
export const credentialUpdateSchema = z.object(credentialFields).strict().partial()
  .superRefine(validCredentialDates)
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field");

export const credentialVerifySchema = z.object({
  verificationSource: z.string().trim().min(1).max(160),
  evidenceNote: z.string().trim().min(1).max(4000),
}).strict();

export type PassportInput = z.infer<typeof passportInputSchema>;
export type CredentialInput = z.infer<typeof credentialInputSchema>;
export type CredentialUpdate = z.infer<typeof credentialUpdateSchema>;
export type CredentialVerifyInput = z.infer<typeof credentialVerifySchema>;
