import { Router } from "express";
import { publicSlugParamsSchema } from "../../../shared/portfolio.js";
import { getValidated, validate } from "../middleware/validate.js";
import { env } from "../config/env.js";
import {
  CodingProfileModel,
  ContributionRecordModel,
  type CodingProfileDocument,
} from "../models/coding-profiles.js";
import { ProfileModel } from "../models/portfolio.js";
import { TenantModel } from "../models/tenant.js";
import { cachedProviderData, syncProviderProfile } from "../modules/integrations/provider-sync.service.js";
import {
  codingProfilePublicDto,
  contributionPublicDto,
} from "../modules/portfolio/serializers.js";
import { ApiError } from "../utils/api-error.js";
import { ok } from "../utils/response.js";

const router = Router();

async function publishedTenant(slug: string) {
  const tenant = await TenantModel.findOne({ slug, status: "active" }).select("_id");
  if (!tenant) {
    throw new ApiError(404, "NOT_FOUND", "Portfolio not found");
  }
  const profile = await ProfileModel.exists({ tenantId: tenant._id, publishState: "published" });
  if (!profile) {
    throw new ApiError(404, "NOT_FOUND", "Portfolio not found");
  }
  return tenant._id;
}

async function profileStats(
  tenantId: import("mongoose").Types.ObjectId,
  profile: CodingProfileDocument,
) {
  if (profile.statsSource === "manual") {
    return {
      stats: profile.publicStats,
      stale: false,
      status: profile.syncStatus,
      lastSyncedAt: profile.lastSyncedAt?.toISOString() ?? null,
      safeErrorCode: null,
    };
  }
  const cache = await cachedProviderData(tenantId, profile.provider);
  if (
    cache.shouldRefresh
    || cache.data.username?.toLowerCase() !== profile.username.toLowerCase()
  ) {
    const refreshed = await syncProviderProfile(tenantId, profile.provider, profile.username);
    const refreshedCache = await cachedProviderData(tenantId, profile.provider);
    return {
      stats: refreshed.stats,
      stale: refreshed.stale,
      status: refreshedCache.status,
      lastSyncedAt: refreshedCache.lastSyncedAt,
      safeErrorCode: refreshed.safeErrorCode ?? null,
    };
  }
  return {
    stats: cache.data.stats ?? {},
    stale: cache.stale,
    status: cache.status,
    lastSyncedAt: cache.lastSyncedAt,
    safeErrorCode: cache.safeErrorCode,
  };
}

router.get(
  "/:slug/github",
  validate(publicSlugParamsSchema, "params"),
  async (_request, response) => {
    const { slug } = getValidated<{ slug: string }>(response, "params");
    const tenantId = await publishedTenant(slug);
    const profile = await CodingProfileModel.findOne({
      tenantId,
      provider: "github",
      visibility: "public",
    });
    if (!profile) {
      throw new ApiError(404, "NOT_FOUND", "GitHub profile not found");
    }
    const result = await profileStats(tenantId, profile);
    const cache = await cachedProviderData(tenantId, "github");
    ok(response, {
      ...codingProfilePublicDto(profile, result.stats),
      syncStatus: result.status,
      lastSyncedAt: result.lastSyncedAt,
      contributionGraph: cache.data.contributionGraph ?? {
        status: env.GITHUB_TOKEN ? "unavailable" : "not_configured",
      },
      stale: result.stale,
      safeErrorCode: result.safeErrorCode,
    });
  },
);

router.get(
  "/:slug/coding-profiles",
  validate(publicSlugParamsSchema, "params"),
  async (_request, response) => {
    const { slug } = getValidated<{ slug: string }>(response, "params");
    const tenantId = await publishedTenant(slug);
    const profiles = await CodingProfileModel.find({ tenantId, visibility: "public" }).sort({ provider: 1 });
    const result = await Promise.all(profiles.map(async (profile) => {
      const stats = await profileStats(tenantId, profile);
      return {
        ...codingProfilePublicDto(profile, stats.stats),
        syncStatus: stats.status,
        lastSyncedAt: stats.lastSyncedAt,
        stale: stats.stale,
        safeErrorCode: stats.safeErrorCode,
      };
    }));
    ok(response, result);
  },
);

router.get(
  "/:slug/contributions",
  validate(publicSlugParamsSchema, "params"),
  async (_request, response) => {
    const { slug } = getValidated<{ slug: string }>(response, "params");
    const tenantId = await publishedTenant(slug);
    const records = await ContributionRecordModel.find({
      tenantId,
      visibility: "public",
    }).sort({ occurredAt: -1 }).limit(200);
    ok(response, records.map(contributionPublicDto));
  },
);

export default router;
