import { Types } from "mongoose";
import { Router } from "express";
import QRCode from "qrcode";
import {
  credentialPublicParamsSchema,
  passportParamsSchema,
  passportSectionNames,
} from "../../../shared/passports.js";
import { env } from "../config/env.js";
import { publicLookupRateLimit } from "../middleware/public-lookup-rate-limit.js";
import { getValidated, validate } from "../middleware/validate.js";
import {
  AchievementModel,
  ProfileModel,
  ProjectModel,
  SkillModel,
} from "../models/portfolio.js";
import {
  CodingProfileModel,
  ContributionRecordModel,
} from "../models/coding-profiles.js";
import { LearningActivityModel, LearningMilestoneModel } from "../models/learning.js";
import { CredentialModel, PassportModel } from "../models/passports.js";
import { TenantModel } from "../models/tenant.js";
import {
  credentialPublicDto,
} from "../modules/passports/serializers.js";
import {
  learningActivityPublicDto,
  learningMilestonePublicDto,
} from "../modules/learning/serializers.js";
import {
  codingProfilePublicDto,
  contributionPublicDto,
} from "../modules/portfolio/serializers.js";
import { ApiError } from "../utils/api-error.js";
import { ok } from "../utils/response.js";

const router = Router();
const notFound = () => new ApiError(404, "NOT_FOUND", "Passport not found");

async function lookupPassport(publicId: string) {
  const passport = await PassportModel.findOne({ publicId });
  const tenantId = passport?.tenantId ?? new Types.ObjectId();
  const [tenant, profile] = await Promise.all([
    TenantModel.findOne({ _id: tenantId, status: "active" }).select("_id slug"),
    ProfileModel.findOne({ tenantId, publishState: "published" })
      .select("_id fullName headline bio location publicFields defaultLocale"),
  ]);
  if (
    !passport
    || passport.visibility === "private"
    || passport.disabledAt
    || !tenant
    || !profile
  ) {
    throw notFound();
  }
  return { passport, tenant, profile };
}

async function publicPassportDto(publicId: string) {
  const { passport, tenant, profile } = await lookupPassport(publicId);
  const tenantId = tenant._id;
  const sections: Record<string, unknown> = {};
  const enabled = (name: (typeof passportSectionNames)[number]) => passport.sectionVisibility[name];

  if (enabled("profile")) {
    sections.profile = {
      fullName: profile.fullName,
      headline: profile.headline ?? null,
      bio: profile.bio ?? null,
      location: profile.publicFields.location ? profile.location ?? null : null,
      defaultLocale: profile.defaultLocale,
    };
  }

  const projectFilter = { tenantId, publishState: "published" as const };
  if (enabled("certificates")) {
    const achievements = await AchievementModel.find({
      tenantId,
      publishState: "published",
      visibility: "public",
    }).sort({ issueDate: -1, createdAt: -1 });
    const achievementIds = achievements.map((achievement) => achievement._id);
    const credentials = achievementIds.length
      ? await CredentialModel.find({ tenantId, achievementId: { $in: achievementIds } })
      : [];
    const credentialsByAchievement = new Map(credentials.map((credential) => [
      credential.achievementId?.toString() ?? "",
      credentialPublicDto(credential),
    ]));
    sections.certificates = achievements.map((achievement) => ({
      title: achievement.title,
      type: achievement.type,
      issuer: achievement.issuer ?? null,
      issueDate: achievement.issueDate?.toISOString() ?? null,
      expiryDate: achievement.expiryDate?.toISOString() ?? null,
      verificationUrl: achievement.verificationUrl ?? null,
      credential: credentialsByAchievement.get(achievement._id.toString()) ?? null,
    }));
  }

  if (enabled("skills")) {
    const skills = await SkillModel.find({ tenantId, publishState: "published" })
      .sort({ category: 1, name: 1 });
    sections.skills = skills.map((skill) => ({
      name: skill.name,
      category: skill.category ?? null,
      status: skill.status,
      progressSelfReported: skill.progressSelfReported,
    }));
  }

  if (enabled("techStack") || enabled("projects")) {
    const projects = await ProjectModel.find(projectFilter).sort({ featured: -1, sortOrder: 1, createdAt: -1 });
    if (enabled("techStack")) {
      sections.techStack = [...new Set(projects.flatMap((project) => project.techStack))].sort();
    }
    if (enabled("projects")) {
      sections.projects = projects.map((project) => ({
        title: project.title,
        slug: project.slug,
        summary: project.summary ?? null,
        description: project.description ?? null,
        techStack: [...project.techStack],
        liveUrl: project.liveUrl ?? null,
        repoUrl: project.repoUrl ?? null,
        status: project.status,
        featured: project.featured,
      }));
    }
  }

  if (enabled("learning")) {
    const [milestones, activities] = await Promise.all([
      LearningMilestoneModel.find({ tenantId, visibility: "public" }).sort({ startedAt: -1 }),
      LearningActivityModel.find({ tenantId, visibility: "public" }).sort({ startAt: -1 }),
    ]);
    sections.learning = {
      milestones: milestones.map(learningMilestonePublicDto),
      activities: activities.map(learningActivityPublicDto),
    };
  }

  if (enabled("codingProfiles")) {
    const profiles = await CodingProfileModel.find({ tenantId, visibility: "public" }).sort({ provider: 1 });
    sections.codingProfiles = profiles.map((profileItem) =>
      codingProfilePublicDto(profileItem, profileItem.publicStats));
  }

  if (enabled("github")) {
    const [github, contributions] = await Promise.all([
      CodingProfileModel.findOne({ tenantId, provider: "github", visibility: "public" }),
      ContributionRecordModel.find({ tenantId, provider: "github", visibility: "public" })
        .sort({ occurredAt: -1 }).limit(200),
    ]);
    sections.github = {
      profile: github ? codingProfilePublicDto(github, github.publicStats) : null,
      contributions: contributions.map(contributionPublicDto),
    };
  }

  return { publicId: passport.publicId, issuedAt: passport.issuedAt.toISOString(), sections };
}

router.get(
  "/passports/:publicId",
  publicLookupRateLimit,
  validate(passportParamsSchema, "params"),
  async (request, response) => {
    const { publicId } = getValidated<{ publicId: string }>(response, "params");
    ok(response, await publicPassportDto(publicId));
  },
);

router.get(
  "/passports/:publicId/qr",
  publicLookupRateLimit,
  validate(passportParamsSchema, "params"),
  async (request, response) => {
    const { publicId } = getValidated<{ publicId: string }>(response, "params");
    const { passport } = await lookupPassport(publicId);
    const url = `${env.CLIENT_ORIGIN}/passport/${passport.publicId}`;
    const svg = await QRCode.toString(url, { type: "svg", errorCorrectionLevel: "M", margin: 2 });
    response
      .status(200)
      .type("image/svg+xml")
      .set("Cache-Control", "public, max-age=300")
      .send(svg);
  },
);

router.get(
  "/credentials/:credentialPublicId",
  publicLookupRateLimit,
  validate(credentialPublicParamsSchema, "params"),
  async (request, response) => {
    const { credentialPublicId } = getValidated<{ credentialPublicId: string }>(response, "params");
    const credential = await CredentialModel.findOne({ publicId: credentialPublicId });
    const tenantId = credential?.tenantId ?? new Types.ObjectId();
    const tenant = await TenantModel.findOne({ _id: tenantId, status: "active" }).select("_id");
    if (!credential || !tenant) throw new ApiError(404, "NOT_FOUND", "Credential not found");
    ok(response, credentialPublicDto(credential));
  },
);

export default router;
