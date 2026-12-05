import { CredentialModel, type CredentialDocument } from "../../models/passports.js";

export interface IssuerVerificationEvidence {
  verificationSource: string;
  evidenceNote: string;
}

/** Trusted callers only: owner-facing routes must never call this function. */
export async function recordIssuerVerification(
  credentialId: string,
  evidence: IssuerVerificationEvidence,
): Promise<CredentialDocument | null> {
  return CredentialModel.findByIdAndUpdate(
    credentialId,
    {
      $set: {
        verificationStatus: "issuer_verified",
        verificationSource: evidence.verificationSource,
        evidenceNote: evidence.evidenceNote,
        verifiedAt: new Date(),
      },
    },
    { new: true, runValidators: true },
  );
}
