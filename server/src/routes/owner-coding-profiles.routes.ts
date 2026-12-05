import { Router } from "express";
import rateLimit from "express-rate-limit";
import {
  codingProfileIdParamsSchema,
  codingProfileInputSchema,
  codingProfileUpdateSchema,
  apiCodingProviders,
  contributionIdParamsSchema,
  contributionInputSchema,
  contributionUpdateSchema,
  githubSyncInputSchema,
  type CodingProfileInput,
  type CodingProfileUpdate,
  type ContributionInput,
  type ContributionUpdate,
} from "../../../shared/coding-profiles.js";
import { getValidated, validate } from "../middleware/validate.js";
import { env } from "../config/env.js";
import {
  CodingProfileModel,
  ContributionRecordModel,
  IntegrationSyncModel,
} from "../models/coding-profiles.js";
import {
  codingProfileOwnerDto,
  contributionOwnerDto,
} from "../modules/portfolio/serializers.js";
import {
  cachedProviderData,
  syncProviderProfile,
} from "../modules/integrations/provider-sync.service.js";
import { ApiError } from "../utils/api-error.js";
import { getTenantId } from "../utils/request-context.js";
import { fail, ok } from "../utils/response.js";

const router = Router();

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}

function duplicateProfileConflict(): never {
  throw new ApiError(409, "CONFLICT", "A profile for this provider already exists", {
    provider: ["Only one profile per provider is allowed in a workspace"],
  });
}

const githubSyncRateLimit = rateLimit({
  windowMs: 60_000,
  limit: 1,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_request, response) => {
    fail(response, 429, {
      code: "RATE_LIMITED",
      message: "GitHub sync is limited to one request per minute.",
    });
  },
});

router.get("/coding-profiles", async (request, response) => {
  const tenantId = getTenantId(request);
  const profiles = await CodingProfileModel.find({ tenantId }).sort({ provider: 1 });
  ok(response, profiles.map(codingProfileOwnerDto));
});

router.post(
  "/coding-profiles",
  validate(codingProfileInputSchema),
  async (_request, response) => {
    const tenantId = getTenantId(_request);
    const input = getValidated<CodingProfileInput>(response, "body");
    try {
      const profile = await CodingProfileModel.create({
        ...input,
        tenantId,
        statsSource: ["github", "gitlab", "codeforces"].includes(input.provider) ? "api" : "manual",
        ...(input.provider === "github" || input.provider === "gitlab" || input.provider === "codeforces"
          ? { publicStats: {} }
          : {}),
        syncStatus: "disabled",
      });
      response.status(201);
      ok(response, codingProfileOwnerDto(profile));
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        duplicateProfileConflict();
      }
      throw error;
    }
  },
);

router.get(
  "/coding-profiles/:id",
  validate(codingProfileIdParamsSchema, "params"),
  async (_request, response) => {
    const tenantId = getTenantId(_request);
    const { id } = getValidated<{ id: string }>(response, "params");
    const profile = await CodingProfileModel.findOne({ _id: id, tenantId });
    if (!profile) {
      throw new ApiError(404, "NOT_FOUND", "Coding profile not found");
    }
    ok(response, codingProfileOwnerDto(profile));
  },
);

router.patch(
  "/coding-profiles/:id",
  validate(codingProfileIdParamsSchema, "params"),
  validate(codingProfileUpdateSchema),
  async (_request, response) => {
    const tenantId = getTenantId(_request);
    const { id } = getValidated<{ id: string }>(response, "params");
    const input = getValidated<CodingProfileUpdate>(response, "body");
    const current = await CodingProfileModel.findOne({ _id: id, tenantId });
    if (!current) {
      throw new ApiError(404, "NOT_FOUND", "Coding profile not found");
    }
    const provider = input.provider ?? current.provider;
    if (
      input.publicStats !== undefined
      && (apiCodingProviders as readonly string[]).includes(provider)
      && Object.keys(input.publicStats).length > 0
    ) {
      throw new ApiError(400, "VALIDATION_ERROR", "Request validation failed", {
        publicStats: ["Stats for this provider are fetched from its official API"],
      });
    }
    try {
      const profile = await CodingProfileModel.findOneAndUpdate(
        { _id: id, tenantId },
        {
          $set: {
            ...input,
            ...(input.provider !== undefined || input.username !== undefined
              ? {
                statsSource: ["github", "gitlab", "codeforces"].includes(provider)
                  ? "api"
                  : "manual",
                syncStatus: "disabled",
                lastSyncedAt: null,
                publicStats: input.publicStats ?? {},
              }
              : input.publicStats !== undefined
                ? { statsSource: "manual" }
              : {}),
          },
        },
        { new: true, runValidators: true },
      );
      if (!profile) {
        throw new ApiError(404, "NOT_FOUND", "Coding profile not found");
      }
      ok(response, codingProfileOwnerDto(profile));
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        duplicateProfileConflict();
      }
      throw error;
    }
  },
);

router.delete(
  "/coding-profiles/:id",
  validate(codingProfileIdParamsSchema, "params"),
  async (_request, response) => {
    const tenantId = getTenantId(_request);
    const { id } = getValidated<{ id: string }>(response, "params");
    const deleted = await CodingProfileModel.deleteOne({ _id: id, tenantId });
    if (deleted.deletedCount === 0) {
      throw new ApiError(404, "NOT_FOUND", "Coding profile not found");
    }
    ok(response, { deleted: true });
  },
);

router.get("/contributions", async (request, response) => {
  const tenantId = getTenantId(request);
  const records = await ContributionRecordModel.find({ tenantId }).sort({ occurredAt: -1 }).limit(200);
  ok(response, records.map(contributionOwnerDto));
});

router.post(
  "/contributions",
  validate(contributionInputSchema),
  async (_request, response) => {
    const tenantId = getTenantId(_request);
    const input = getValidated<ContributionInput>(response, "body");
    const record = await ContributionRecordModel.create({
      ...input,
      tenantId,
      sourceAttribution: "owner_entered",
      sourceVerified: false,
    });
    response.status(201);
    ok(response, contributionOwnerDto(record));
  },
);

router.get(
  "/contributions/:id",
  validate(contributionIdParamsSchema, "params"),
  async (_request, response) => {
    const tenantId = getTenantId(_request);
    const { id } = getValidated<{ id: string }>(response, "params");
    const record = await ContributionRecordModel.findOne({ _id: id, tenantId });
    if (!record) {
      throw new ApiError(404, "NOT_FOUND", "Contribution not found");
    }
    ok(response, contributionOwnerDto(record));
  },
);

router.patch(
  "/contributions/:id",
  validate(contributionIdParamsSchema, "params"),
  validate(contributionUpdateSchema),
  async (_request, response) => {
    const tenantId = getTenantId(_request);
    const { id } = getValidated<{ id: string }>(response, "params");
    const input = getValidated<ContributionUpdate>(response, "body");
    const current = await ContributionRecordModel.findOne({ _id: id, tenantId });
    if (!current) {
      throw new ApiError(404, "NOT_FOUND", "Contribution not found");
    }
    if (current.sourceVerified && Object.keys(input).some((field) => field !== "visibility")) {
      throw new ApiError(409, "CONFLICT", "Provider-verified contribution details cannot be edited", {
        sourceVerified: ["Only visibility can be changed for provider-verified records"],
      });
    }
    const record = await ContributionRecordModel.findOneAndUpdate(
      { _id: id, tenantId },
      { $set: input },
      { new: true, runValidators: true },
    );
    if (!record) {
      throw new ApiError(404, "NOT_FOUND", "Contribution not found");
    }
    ok(response, contributionOwnerDto(record));
  },
);

router.delete(
  "/contributions/:id",
  validate(contributionIdParamsSchema, "params"),
  async (_request, response) => {
    const tenantId = getTenantId(_request);
    const { id } = getValidated<{ id: string }>(response, "params");
    const deleted = await ContributionRecordModel.deleteOne({ _id: id, tenantId });
    if (deleted.deletedCount === 0) {
      throw new ApiError(404, "NOT_FOUND", "Contribution not found");
    }
    ok(response, { deleted: true });
  },
);

router.post(
  "/integrations/github/sync",
  githubSyncRateLimit,
  validate(githubSyncInputSchema),
  async (_request, response) => {
    const tenantId = getTenantId(_request);
    const { username } = getValidated<{ username: string }>(response, "body");
    const result = await syncProviderProfile(tenantId, "github", username);
    const cache = await cachedProviderData(tenantId, "github");
    const sync = await IntegrationSyncModel.findOne({ tenantId, provider: "github" });
    if (result.safeErrorCode && !result.stale) {
      response.status(503);
      fail(response, 503, {
        code: "INTERNAL",
        message: "GitHub data is temporarily unavailable.",
      });
      return;
    }
    ok(response, {
      provider: "github",
      username,
      stats: result.stats,
      contributionGraph: cache.data.contributionGraph ?? {
        status: env.GITHUB_TOKEN ? "unavailable" : "not_configured",
      },
      stale: result.stale,
      lastSyncedAt: sync?.lastSyncedAt?.toISOString() ?? null,
      safeErrorCode: result.safeErrorCode ?? null,
    });
  },
);

router.get("/integrations/status", async (request, response) => {
  const tenantId = getTenantId(request);
  const syncs = await IntegrationSyncModel.find({ tenantId }).sort({ provider: 1 });
  ok(response, syncs.map((sync) => ({
    provider: sync.provider,
    status: sync.status,
    lastSyncedAt: sync.lastSyncedAt?.toISOString() ?? null,
    nextSyncAt: sync.nextSyncAt?.toISOString() ?? null,
    safeErrorCode: sync.safeErrorCode ?? null,
  })));
});

export default router;
