import { env } from "../../config/env.js";
import type { CredentialDocument, PassportDocument } from "../../models/passports.js";

export function credentialStatusAt(credential: CredentialDocument, at = new Date()) {
  if (credential.revokedAt) return "revoked" as const;
  if (credential.expiresAt && credential.expiresAt <= at) return "expired" as const;
  return credential.verificationStatus;
}

export function credentialOwnerDto(credential: CredentialDocument, at = new Date()) {
  return {
    id: credential._id.toString(),
    publicId: credential.publicId,
    achievementId: credential.achievementId?.toString() ?? null,
    title: credential.title,
    issuer: credential.issuer,
    credentialId: credential.credentialId ?? null,
    verificationUrl: credential.verificationUrl ?? null,
    issuedAt: credential.issuedAt?.toISOString() ?? null,
    expiresAt: credential.expiresAt?.toISOString() ?? null,
    revokedAt: credential.revokedAt?.toISOString() ?? null,
    verificationStatus: credentialStatusAt(credential, at),
    verifiedAt: credential.verifiedAt?.toISOString() ?? null,
    verificationSource: credential.verificationSource ?? null,
    evidenceNote: credential.evidenceNote ?? null,
    createdAt: credential.createdAt.toISOString(),
    updatedAt: credential.updatedAt.toISOString(),
  };
}

export function credentialPublicDto(credential: CredentialDocument, at = new Date()) {
  return {
    title: credential.title,
    issuer: credential.issuer,
    credentialId: credential.credentialId ?? null,
    verificationUrl: credential.verificationUrl ?? null,
    issuedAt: credential.issuedAt?.toISOString() ?? null,
    expiresAt: credential.expiresAt?.toISOString() ?? null,
    verificationStatus: credentialStatusAt(credential, at),
    verifiedAt: credential.verifiedAt?.toISOString() ?? null,
  };
}

export function passportOwnerDto(passport: PassportDocument) {
  return {
    publicId: passport.publicId,
    passportUrl: `${env.CLIENT_ORIGIN}/passport/${passport.publicId}`,
    visibility: passport.visibility,
    sectionVisibility: {
      profile: passport.sectionVisibility.profile,
      certificates: passport.sectionVisibility.certificates,
      skills: passport.sectionVisibility.skills,
      techStack: passport.sectionVisibility.techStack,
      projects: passport.sectionVisibility.projects,
      learning: passport.sectionVisibility.learning,
      codingProfiles: passport.sectionVisibility.codingProfiles,
      github: passport.sectionVisibility.github,
    },
    disabledAt: passport.disabledAt?.toISOString() ?? null,
    issuedAt: passport.issuedAt.toISOString(),
    createdAt: passport.createdAt.toISOString(),
    updatedAt: passport.updatedAt.toISOString(),
  };
}
