import { randomBytes } from "node:crypto";
import { Router } from "express";
import { Types } from "mongoose";
import {
  credentialIdParamsSchema,
  credentialInputSchema,
  credentialUpdateSchema,
  passportInputSchema,
  type CredentialInput,
  type CredentialUpdate,
  type PassportInput,
} from "../../../shared/passports.js";
import { AchievementModel } from "../models/portfolio.js";
import { CredentialModel, PassportModel } from "../models/passports.js";
import { credentialOwnerDto, passportOwnerDto } from "../modules/passports/serializers.js";
import { getValidated, validate } from "../middleware/validate.js";
import { ApiError } from "../utils/api-error.js";
import { getTenantId } from "../utils/request-context.js";
import { ok } from "../utils/response.js";

const router = Router();

function newPublicId(): string {
  return randomBytes(24).toString("base64url");
}

async function passportForTenant(tenantId: Types.ObjectId) {
  let passport = await PassportModel.findOne({ tenantId });
  if (passport) return passport;
  try {
    passport = await PassportModel.create({
      tenantId,
      publicId: newPublicId(),
      visibility: "private",
      sectionVisibility: {},
    });
    return passport;
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) {
      const concurrent = await PassportModel.findOne({ tenantId });
      if (concurrent) return concurrent;
    }
    throw error;
  }
}

async function assertAchievementTenant(
  tenantId: Types.ObjectId,
  achievementId: string | null | undefined,
): Promise<void> {
  if (achievementId == null) return;
  if (!(await AchievementModel.exists({ _id: achievementId, tenantId }))) {
    throw new ApiError(400, "VALIDATION_ERROR", "Achievement must belong to this workspace", {
      achievementId: ["Achievement is invalid for this workspace"],
    });
  }
}

function rejectOwnerManagedVerificationStatus(request: { body?: unknown }, _response: unknown, next: (error?: unknown) => void): void {
  const body = request.body;
  if (body && typeof body === "object" && "verificationStatus" in body) {
    const status = (body as { verificationStatus?: unknown }).verificationStatus;
    if (status !== "link_provided" && status !== "owner_entered" && status !== "unverified") {
      next(new ApiError(403, "FORBIDDEN", "Credential verification status is assigned by the server"));
      return;
    }
  }
  next();
}

router.get("/passport", async (request, response) => {
  const passport = await passportForTenant(getTenantId(request));
  ok(response, passportOwnerDto(passport));
});

router.put("/passport", validate(passportInputSchema), async (request, response) => {
  const tenantId = getTenantId(request);
  const input = getValidated<PassportInput>(response, "body");
  const passport = await passportForTenant(tenantId);
  passport.visibility = input.visibility;
  passport.sectionVisibility = input.sectionVisibility;
  await passport.save();
  ok(response, passportOwnerDto(passport));
});

router.post("/passport/rotate-id", async (request, response) => {
  const passport = await passportForTenant(getTenantId(request));
  passport.publicId = newPublicId();
  await passport.save();
  ok(response, passportOwnerDto(passport));
});

router.post("/passport/disable", async (request, response) => {
  const passport = await passportForTenant(getTenantId(request));
  passport.disabledAt ??= new Date();
  await passport.save();
  ok(response, passportOwnerDto(passport));
});

router.get("/credentials", async (request, response) => {
  const credentials = await CredentialModel.find({ tenantId: getTenantId(request) })
    .sort({ issuedAt: -1, createdAt: -1 });
  ok(response, credentials.map((credential) => credentialOwnerDto(credential)));
});

router.post(
  "/credentials",
  rejectOwnerManagedVerificationStatus,
  validate(credentialInputSchema),
  async (request, response) => {
    const tenantId = getTenantId(request);
    const input = getValidated<CredentialInput>(response, "body");
    await assertAchievementTenant(tenantId, input.achievementId);
    if (input.verificationStatus === "link_provided" && !input.verificationUrl) {
      throw new ApiError(400, "VALIDATION_ERROR", "A link-provided credential requires a URL", {
        verificationUrl: ["Provide a verification URL"],
      });
    }
    const credential = await CredentialModel.create({
      ...input,
      tenantId,
      publicId: newPublicId(),
      achievementId: input.achievementId ? new Types.ObjectId(input.achievementId) : null,
      verificationStatus: input.verificationUrl
        ? "link_provided"
        : input.verificationStatus ?? "owner_entered",
      verifiedAt: undefined,
      verificationSource: undefined,
    });
    response.status(201);
    ok(response, credentialOwnerDto(credential));
  },
);

router.get("/credentials/:id", validate(credentialIdParamsSchema, "params"), async (request, response) => {
  const { id } = getValidated<{ id: string }>(response, "params");
  const credential = await CredentialModel.findOne({ _id: id, tenantId: getTenantId(request) });
  if (!credential) throw new ApiError(404, "NOT_FOUND", "Credential not found");
  ok(response, credentialOwnerDto(credential));
});

router.patch(
  "/credentials/:id",
  validate(credentialIdParamsSchema, "params"),
  rejectOwnerManagedVerificationStatus,
  validate(credentialUpdateSchema),
  async (request, response) => {
    const tenantId = getTenantId(request);
    const { id } = getValidated<{ id: string }>(response, "params");
    const input = getValidated<CredentialUpdate>(response, "body");
    const current = await CredentialModel.findOne({ _id: id, tenantId });
    if (!current) throw new ApiError(404, "NOT_FOUND", "Credential not found");
    await assertAchievementTenant(tenantId, input.achievementId);
    const mergedUrl = input.verificationUrl === undefined ? current.verificationUrl : input.verificationUrl;
    const mergedIssuedAt = input.issuedAt === undefined ? current.issuedAt : input.issuedAt;
    const mergedExpiresAt = input.expiresAt === undefined ? current.expiresAt : input.expiresAt;
    if (mergedIssuedAt && mergedExpiresAt && mergedExpiresAt < mergedIssuedAt) {
      throw new ApiError(400, "VALIDATION_ERROR", "Expiry cannot precede issue date", {
        expiresAt: ["Expiry cannot precede issue date"],
      });
    }
    if (input.verificationStatus === "link_provided" && !mergedUrl) {
      throw new ApiError(400, "VALIDATION_ERROR", "A link-provided credential requires a URL", {
        verificationUrl: ["Provide a verification URL"],
      });
    }
    const verificationEvidenceChanged = [
      "title", "issuer", "credentialId", "verificationUrl", "issuedAt", "expiresAt", "achievementId", "evidenceNote",
    ].some((key) => Object.hasOwn(input, key));
    const update: Record<string, unknown> = { ...input };
    if (input.achievementId !== undefined) {
      update.achievementId = input.achievementId === null ? null : new Types.ObjectId(input.achievementId);
    }
    if (verificationEvidenceChanged) {
      update.verificationStatus = mergedUrl ? "link_provided" : "owner_entered";
      update.verifiedAt = null;
      update.verificationSource = null;
    } else if (input.verificationStatus !== undefined) {
      update.verificationStatus = input.verificationStatus;
    }
    const updated = await CredentialModel.findOneAndUpdate(
      { _id: id, tenantId },
      { $set: update },
      { new: true, runValidators: true },
    );
    if (!updated) throw new ApiError(404, "NOT_FOUND", "Credential not found");
    ok(response, credentialOwnerDto(updated));
  },
);

router.delete("/credentials/:id", validate(credentialIdParamsSchema, "params"), async (request, response) => {
  const { id } = getValidated<{ id: string }>(response, "params");
  const revoked = await CredentialModel.findOneAndUpdate(
    { _id: id, tenantId: getTenantId(request), revokedAt: { $exists: false } },
    { $set: { revokedAt: new Date() } },
    { new: true },
  );
  if (revoked) {
    ok(response, { deleted: true });
    return;
  }
  const existing = await CredentialModel.exists({ _id: id, tenantId: getTenantId(request) });
  if (!existing) throw new ApiError(404, "NOT_FOUND", "Credential not found");
  ok(response, { deleted: true });
});

export default router;
