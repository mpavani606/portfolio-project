import { randomUUID } from "node:crypto";
import mongoose, { Types } from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import app from "../app.js";
import { env } from "../config/env.js";
import { CareerAssessmentModel, RecommendationModel, RecruiterProfileModel } from "../models/career.js";
import { CodingProfileModel } from "../models/coding-profiles.js";
import { ResumeModel } from "../models/content-cms.js";
import { AchievementModel, CareerEntryModel, ProfileModel, ProjectModel, SkillModel } from "../models/portfolio.js";
import { SessionModel } from "../models/session.js";
import { TenantModel } from "../models/tenant.js";
import { UserModel } from "../models/user.js";
import { assertTenantIsolation } from "./helpers/assert-tenant-isolation.js";
import { tenantModelIsolationResource } from "./helpers/tenant-model-isolation.js";
import { createCsrfToken, createOpaqueToken, hashToken } from "../utils/tokens.js";
import { rubricVersion, rubrics, scoreReadiness } from "../modules/career/rubrics/v1.js";

interface Owner { cookie: string; csrf: string; slug: string; tenantId: Types.ObjectId }
async function createOwner(): Promise<Owner> {
  const suffix = randomUUID().replace(/-/g, "").slice(0, 16);
  const user = await UserModel.create({ email: `career-${suffix}@example.test`, passwordHash: "test-only-hash", isVerified: true });
  const tenant = await TenantModel.create({ ownerId: user._id, slug: `career-${suffix}`, displayName: `Career ${suffix}` });
  const token = createOpaqueToken(); const csrf = createCsrfToken();
  await SessionModel.create({ sessionIdHash: hashToken(token), userId: user._id, tenantId: tenant._id, expiresAt: new Date(Date.now() + 3600000), tokenVersion: user.tokenVersion });
  return { cookie: `qm_session=${token}; qm_csrf=${csrf}`, csrf, slug: tenant.slug, tenantId: tenant._id };
}
const get = (owner: Owner, path: string) => request(app).get(path).set("Cookie", owner.cookie);
const post = (owner: Owner, path: string, body: object) => request(app).post(path).set("Cookie", owner.cookie).set("x-csrf-token", owner.csrf).send(body);
const patchRequest = (owner: Owner, path: string, body: object) => request(app).patch(path).set("Cookie", owner.cookie).set("x-csrf-token", owner.csrf).send(body);

beforeAll(async () => {
  await mongoose.connect(env.MONGODB_URI, { dbName: `qm-career-${process.pid}-${randomUUID().replace(/-/g, "")}` });
  await Promise.all([UserModel.init(), TenantModel.init(), SessionModel.init(), RecruiterProfileModel.init(), CareerAssessmentModel.init(), RecommendationModel.init(), ProfileModel.init(), ProjectModel.init(), SkillModel.init(), AchievementModel.init(), CareerEntryModel.init(), ResumeModel.init(), CodingProfileModel.init()]);
});
afterEach(async () => {
  await Promise.all([SessionModel.deleteMany({}), TenantModel.deleteMany({}), UserModel.deleteMany({}), RecruiterProfileModel.deleteMany({}), CareerAssessmentModel.deleteMany({}), RecommendationModel.deleteMany({}), ProfileModel.deleteMany({}), ProjectModel.deleteMany({}), SkillModel.deleteMany({}), AchievementModel.deleteMany({}), CareerEntryModel.deleteMany({}), ResumeModel.deleteMany({}), CodingProfileModel.deleteMany({})]);
});
afterAll(async () => { await mongoose.disconnect(); });

describe("career readiness and recruiter mode", () => {
  it("scores fixed inputs transparently and changes score when one answer changes", () => {
    expect(rubricVersion).toBe("v1");
    const criteria = rubrics.backend;
    const baseline = criteria.map((criterion) => ({ criterionId: criterion.id, level: 0, source: criterion.source }));
    const first = scoreReadiness(baseline, criteria);
    baseline[0] = { ...baseline[0]!, level: 3 };
    const changed = scoreReadiness(baseline, criteria);
    expect(first.score).toBe(0); expect(changed.score).toBeGreaterThan(first.score);
    expect(first.methodology).toContain("guidance, not a hiring prediction");
    expect(first.breakdown).toHaveLength(criteria.length);
  });

  it("keeps public recruiter data selected, published, and limited to enabled contacts", async () => {
    const owner = await createOwner(); const privateMarker = "PRIVATE_JOB_APPLICATION_INTERVIEW_NOTES_84Z";
    const project = await ProjectModel.create({ tenantId: owner.tenantId, title: "Selected Project", slug: "selected-project", summary: "public project summary", techStack: ["TypeScript"], status: "completed", featured: false, sortOrder: 0, publishState: "published" });
    const secondProject = await ProjectModel.create({ tenantId: owner.tenantId, title: "Selected Project Two", slug: "selected-project-two", summary: "another public project", techStack: ["Node.js"], status: "completed", featured: false, sortOrder: 2, publishState: "published" });
    await ProjectModel.create({ tenantId: owner.tenantId, title: privateMarker, slug: "not-selected", status: "completed", featured: false, sortOrder: 1, publishState: "published" });
    const skill = await SkillModel.create({ tenantId: owner.tenantId, name: "TypeScript", status: "practicing", publishState: "published" });
    const achievement = await AchievementModel.create({ tenantId: owner.tenantId, title: "Public Certificate", type: "certificate", visibility: "public", publishState: "published" });
    const career = await CareerEntryModel.create({ tenantId: owner.tenantId, kind: "experience", title: "Public role", description: privateMarker, publishState: "draft" });
    const resume = await ResumeModel.create({ tenantId: owner.tenantId, label: "Public CV", type: "backend", storageKey: "private-storage-key", originalName: "cv.pdf", sizeBytes: 20, mime: "application/pdf", sha256: "a".repeat(64), version: 1, isActive: true, visibility: "public" });
    await ProfileModel.create({ tenantId: owner.tenantId, fullName: "Owner", contactEmail: "hidden@example.test", socialLinks: [{ label: "LinkedIn", url: "https://www.linkedin.com/in/example" }], publicFields: { email: false, location: false }, defaultLocale: "en", publishState: "published" });
    await RecruiterProfileModel.create({ tenantId: owner.tenantId, summary: "Backend engineer", targetRoles: ["Backend"], workPreferences: { workModes: ["remote"], employmentTypes: [], relocation: false }, availability: "open", selectedProjectIds: [project._id, secondProject._id], selectedSkillIds: [skill._id], selectedAchievementIds: [achievement._id], selectedCareerEntryIds: [career._id], allowedResumeIds: [resume._id], contactPhone: "+1-555-0000", contactActions: { email: false, linkedinUrl: true, phone: false }, visibility: "public" });
    const response = await request(app).get(`/api/public/${owner.slug}/recruiter`).expect(200);
    const json = JSON.stringify(response.body);
    expect(json).toContain("Selected Project"); expect(json).toContain("Selected Project Two"); expect(json).not.toContain("not-selected");
    expect(json).not.toContain(privateMarker); expect(json).not.toContain("hidden@example.test"); expect(json).not.toContain("+1-555-0000");
    expect(json).toContain("linkedin.com/in/example"); expect(json).toContain("Public CV");
    expect(json).not.toContain("private-storage-key"); expect(json).not.toContain(owner.tenantId.toString());
    expect(response.body.data.careerEntries).toEqual([]);
  });

  it("generates explicit unique recommendations and reopens expired snoozes", async () => {
    const owner = await createOwner();
    await ProjectModel.create({ tenantId: owner.tenantId, title: "No demo", slug: "no-demo", status: "completed", featured: false, sortOrder: 0, publishState: "published" });
    await post(owner, "/api/owner/recommendations/refresh", {}).expect(200);
    await post(owner, "/api/owner/recommendations/refresh", {}).expect(200);
    expect(await RecommendationModel.countDocuments({ tenantId: owner.tenantId, ruleKey: "resume-missing" })).toBe(1);
    const recommendation = await RecommendationModel.findOne({ tenantId: owner.tenantId, ruleKey: "resume-missing" }).orFail();
    await patchRequest(owner, `/api/owner/recommendations/${recommendation._id}`, { status: "snoozed", snoozedUntil: new Date(Date.now() + 86_400_000).toISOString() }).expect(200);
    await RecommendationModel.updateOne({ _id: recommendation._id }, { $set: { snoozedUntil: new Date(Date.now() - 1000) } });
    const response = await get(owner, "/api/owner/recommendations").expect(200);
    expect(response.body.data.find((item: { id: string }) => item.id === recommendation._id.toString()).status).toBe("open");
  });

  it("creates successive assessments with changed answers and scopes records to tenant", async () => {
    const owner = await createOwner();
    const first = await post(owner, "/api/owner/career-assessments", { targetRole: "backend", answers: [{ criterionId: "interview-preparation", level: 1 }] }).expect(201);
    const second = await post(owner, "/api/owner/career-assessments", { targetRole: "backend", answers: [{ criterionId: "interview-preparation", level: 3 }] }).expect(201);
    expect(second.body.data.readinessSummary.score).toBeGreaterThan(first.body.data.readinessSummary.score);
    expect(first.body.data.answers.some((answer: { source: string }) => answer.source === "imported")).toBe(true);
    expect(first.body.data.readinessSummary.methodology).toContain("Readiness score =");
    await assertTenantIsolation(tenantModelIsolationResource({ model: RecruiterProfileModel, build: (value) => ({ summary: value, targetRoles: [], workPreferences: { workModes: [], employmentTypes: [], relocation: false }, availability: "not_looking" as const, selectedProjectIds: [], selectedSkillIds: [], selectedAchievementIds: [], selectedCareerEntryIds: [], allowedResumeIds: [], contactActions: { email: false, linkedinUrl: false, phone: false }, visibility: "private" as const }), getValue: (doc) => doc.summary, update: (value) => ({ summary: value }) }));
    await assertTenantIsolation(tenantModelIsolationResource({ model: CareerAssessmentModel, build: (value) => ({ targetRole: "custom" as const, rubricVersion: "v1", answers: [], readinessSummary: { score: 0, breakdown: [], methodology: value }, assessedAt: new Date() }), getValue: (doc) => doc.readinessSummary.methodology, update: (value) => ({ readinessSummary: { score: 0, breakdown: [], methodology: value } }) }));
    await assertTenantIsolation(tenantModelIsolationResource({ model: RecommendationModel, build: (value) => ({ ruleKey: value, category: "test", reason: value, actionUrl: "/dashboard", priority: 1, status: "open" as const, generatedAt: new Date() }), getValue: (doc) => doc.reason, update: (value) => ({ reason: value }) }));
  });
});
