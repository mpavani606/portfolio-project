import { randomBytes, randomUUID } from "node:crypto";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import app from "../app.js";
import { env } from "../config/env.js";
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
import { SessionModel } from "../models/session.js";
import { TenantModel } from "../models/tenant.js";
import { UserModel } from "../models/user.js";
import { createCsrfToken, createOpaqueToken, hashToken } from "../utils/tokens.js";

async function createOwner() {
  const suffix = randomUUID().replace(/-/g, "").slice(0, 16);
  const user = await UserModel.create({
    email: `pass-sections-${suffix}@example.test`,
    passwordHash: "test-only-hash",
    isVerified: true,
  });
  const tenant = await TenantModel.create({
    ownerId: user._id,
    slug: `pass-sections-${suffix}`,
    displayName: `Passport Sections ${suffix}`,
  });
  const token = createOpaqueToken();
  const csrf = createCsrfToken();
  await SessionModel.create({
    sessionIdHash: hashToken(token),
    userId: user._id,
    tenantId: tenant._id,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    tokenVersion: user.tokenVersion,
  });
  return {
    tenantId: tenant._id,
    cookie: `qm_session=${token}; qm_csrf=${csrf}`,
    csrf,
  };
}

beforeAll(async () => {
  const dbName = process.env.PASSPORT_TEST_DB_NAME
    ?? `qm-passport-sections-${process.pid}-${randomUUID().replace(/-/g, "")}`;
  await mongoose.connect(env.MONGODB_URI, { dbName });
  await Promise.all([
    UserModel.init(),
    TenantModel.init(),
    SessionModel.init(),
    ProfileModel.init(),
    ProjectModel.init(),
    SkillModel.init(),
    AchievementModel.init(),
    LearningActivityModel.init(),
    LearningMilestoneModel.init(),
    CodingProfileModel.init(),
    ContributionRecordModel.init(),
    PassportModel.init(),
    CredentialModel.init(),
  ]);
});

afterEach(async () => {
  await Promise.all([
    SessionModel.deleteMany({}),
    TenantModel.deleteMany({}),
    UserModel.deleteMany({}),
    ProfileModel.deleteMany({}),
    ProjectModel.deleteMany({}),
    SkillModel.deleteMany({}),
    AchievementModel.deleteMany({}),
    LearningActivityModel.deleteMany({}),
    LearningMilestoneModel.deleteMany({}),
    CodingProfileModel.deleteMany({}),
    ContributionRecordModel.deleteMany({}),
    PassportModel.deleteMany({}),
    CredentialModel.deleteMany({}),
  ]);
});

afterAll(async () => {
  await mongoose.disconnect();
});

describe("passport public section selection", () => {
  it("includes enabled public sections and omits drafts, private records, and private fields", async () => {
    const owner = await createOwner();
    const passport = await request(app)
      .get("/api/owner/passport")
      .set("Cookie", owner.cookie)
      .expect(200);
    const publicId = passport.body.data.publicId as string;
    await request(app)
      .put("/api/owner/passport")
      .set("Cookie", owner.cookie)
      .set("x-csrf-token", owner.csrf)
      .send({
        visibility: "public",
        sectionVisibility: {
          profile: true,
          certificates: true,
          skills: true,
          techStack: true,
          projects: true,
          learning: true,
          codingProfiles: true,
          github: true,
        },
      })
      .expect(200);
    await ProfileModel.create({
      tenantId: owner.tenantId,
      fullName: "Passport Public Person",
      contactEmail: "passport-private@example.test",
      location: "HIDDEN_PRIVATE_LOCATION_10c4",
      publishState: "published",
    });
    await ProjectModel.create([
      {
        tenantId: owner.tenantId,
        publishState: "published",
        title: "Visible Project",
        slug: "visible-project",
        techStack: ["TypeScript", "Node.js"],
      },
      {
        tenantId: owner.tenantId,
        publishState: "draft",
        title: "HIDDEN_DRAFT_PROJECT_63e1",
        slug: "hidden-project",
      },
    ]);
    await SkillModel.create([
      { tenantId: owner.tenantId, publishState: "published", name: "Visible Skill" },
      { tenantId: owner.tenantId, publishState: "draft", name: "HIDDEN_DRAFT_SKILL_13b7" },
    ]);
    const [publicAchievement] = await AchievementModel.create([
      {
        tenantId: owner.tenantId,
        publishState: "published",
        visibility: "public",
        title: "Visible Certificate",
        type: "certificate",
      },
      {
        tenantId: owner.tenantId,
        publishState: "published",
        visibility: "private",
        title: "HIDDEN_PRIVATE_CERT_09c2",
        type: "certificate",
      },
    ]);
    await CredentialModel.create({
      tenantId: owner.tenantId,
      publicId: randomBytes(24).toString("base64url"),
      achievementId: publicAchievement._id,
      title: "Visible Certificate Credential",
      issuer: "Example Issuer",
      verificationStatus: "link_provided",
      verificationUrl: "https://issuer.example/credential/123",
      evidenceNote: "HIDDEN_CREDENTIAL_EVIDENCE_754a",
      verificationSource: "HIDDEN_VERIFICATION_SOURCE_9753",
    });
    await LearningActivityModel.create([
      {
        tenantId: owner.tenantId,
        title: "Visible Study Activity",
        activityType: "study",
        startAt: new Date("2026-01-01T10:00:00Z"),
        endAt: new Date("2026-01-01T11:00:00Z"),
        timezone: "UTC",
        durationMinutes: 60,
        completed: true,
        visibility: "public",
        privateNotes: "HIDDEN_ACTIVITY_NOTE_443a",
        publicSummary: "A public summary.",
      },
      {
        tenantId: owner.tenantId,
        title: "HIDDEN_PRIVATE_ACTIVITY_1415",
        activityType: "study",
        startAt: new Date("2026-01-02T10:00:00Z"),
        endAt: new Date("2026-01-02T11:00:00Z"),
        timezone: "UTC",
        durationMinutes: 60,
        visibility: "private",
      },
    ]);
    await LearningMilestoneModel.create({
      tenantId: owner.tenantId,
      title: "Visible Milestone",
      status: "completed",
      notes: "HIDDEN_MILESTONE_NOTE_4ba0",
      publicSummary: "A public milestone summary.",
      visibility: "public",
    });
    await CodingProfileModel.create([
      {
        tenantId: owner.tenantId,
        provider: "github",
        username: "public-user",
        profileUrl: "https://github.com/public-user",
        publicStats: { repositoryCount: 1 },
        statsSource: "manual",
        syncStatus: "disabled",
        visibility: "public",
      },
      {
        tenantId: owner.tenantId,
        provider: "gitlab",
        username: "private-user",
        profileUrl: "https://gitlab.com/private-user",
        publicStats: {},
        statsSource: "manual",
        syncStatus: "disabled",
        visibility: "private",
      },
    ]);
    await ContributionRecordModel.create([
      {
        tenantId: owner.tenantId,
        provider: "github",
        repository: "public-user/project",
        contributionType: "pr",
        title: "Visible contribution",
        url: "https://github.com/public-user/project/pull/1",
        occurredAt: new Date("2026-01-01T00:00:00Z"),
        sourceAttribution: "owner_entered",
        sourceVerified: false,
        visibility: "public",
      },
      {
        tenantId: owner.tenantId,
        provider: "github",
        repository: "private-user/project",
        contributionType: "issue",
        title: "HIDDEN_PRIVATE_CONTRIBUTION_33c9",
        url: "https://github.com/private-user/project/issues/1",
        occurredAt: new Date("2026-01-02T00:00:00Z"),
        sourceAttribution: "owner_entered",
        sourceVerified: false,
        visibility: "private",
      },
    ]);

    const response = await request(app).get(`/api/public/passports/${publicId}`).expect(200);
    const sections = response.body.data.sections as Record<string, unknown>;
    expect(Object.keys(sections).sort()).toEqual([
      "certificates", "codingProfiles", "github", "learning", "profile", "projects", "skills", "techStack",
    ]);
    expect(sections.projects).toHaveLength(1);
    expect((sections.profile as { location: string | null }).location).toBeNull();
    expect(sections.techStack).toEqual(["Node.js", "TypeScript"]);
    expect(sections.skills).toHaveLength(1);
    expect(sections.certificates).toHaveLength(1);
    expect((sections.learning as { activities: unknown[] }).activities).toHaveLength(1);
    expect((sections.learning as { milestones: unknown[] }).milestones).toHaveLength(1);
    expect(sections.codingProfiles).toHaveLength(1);
    expect((sections.github as { contributions: unknown[] }).contributions).toHaveLength(1);
    const serialized = JSON.stringify(response.body);
    for (const hiddenValue of [
      "passport-private@example.test",
      "HIDDEN_PRIVATE_LOCATION_10c4",
      "HIDDEN_DRAFT_PROJECT_63e1",
      "HIDDEN_DRAFT_SKILL_13b7",
      "HIDDEN_PRIVATE_CERT_09c2",
      "HIDDEN_CREDENTIAL_EVIDENCE_754a",
      "HIDDEN_VERIFICATION_SOURCE_9753",
      "HIDDEN_ACTIVITY_NOTE_443a",
      "HIDDEN_PRIVATE_ACTIVITY_1415",
      "HIDDEN_MILESTONE_NOTE_4ba0",
      "private-user",
      "HIDDEN_PRIVATE_CONTRIBUTION_33c9",
      "tenantId",
      "ownerId",
    ]) {
      expect(serialized).not.toContain(hiddenValue);
    }
  });
});
