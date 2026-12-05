import { randomUUID } from "node:crypto";
import mongoose, { Types } from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import app from "../app.js";
import { env } from "../config/env.js";
import {
  AchievementModel,
  GoalModel,
  ProfileModel,
  SkillModel,
} from "../models/portfolio.js";
import {
  LearningActivityModel,
  LearningMilestoneModel,
  LearningSettingsModel,
} from "../models/learning.js";
import { SessionModel } from "../models/session.js";
import { TenantModel } from "../models/tenant.js";
import { UserModel } from "../models/user.js";
import { assertTenantIsolation } from "./helpers/assert-tenant-isolation.js";
import { tenantModelIsolationResource } from "./helpers/tenant-model-isolation.js";
import { createCsrfToken, createOpaqueToken, hashToken } from "../utils/tokens.js";

interface OwnerSession {
  cookie: string;
  csrf: string;
  slug: string;
  tenantId: Types.ObjectId;
}

async function createOwnerSession(): Promise<OwnerSession> {
  const suffix = randomUUID().replace(/-/g, "").slice(0, 16);
  const user = await UserModel.create({
    email: `learning-${suffix}@example.test`,
    passwordHash: "test-only-hash",
    isVerified: true,
  });
  const tenant = await TenantModel.create({
    ownerId: user._id,
    slug: `learning-${suffix}`,
    displayName: `Learning ${suffix}`,
  });
  const sessionToken = createOpaqueToken();
  const csrf = createCsrfToken();
  await SessionModel.create({
    sessionIdHash: hashToken(sessionToken),
    userId: user._id,
    tenantId: tenant._id,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    tokenVersion: user.tokenVersion,
  });
  return {
    cookie: `qm_session=${sessionToken}; qm_csrf=${csrf}`,
    csrf,
    slug: tenant.slug,
    tenantId: tenant._id,
  };
}

function ownerGet(owner: OwnerSession, path: string) {
  return request(app).get(path).set("Cookie", owner.cookie);
}

function ownerPost(owner: OwnerSession, path: string, body: object) {
  return request(app)
    .post(path)
    .set("Cookie", owner.cookie)
    .set("x-csrf-token", owner.csrf)
    .send(body);
}

function ownerPatch(owner: OwnerSession, path: string, body: object) {
  return request(app)
    .patch(path)
    .set("Cookie", owner.cookie)
    .set("x-csrf-token", owner.csrf)
    .send(body);
}

function ownerPut(owner: OwnerSession, path: string, body: object) {
  return request(app)
    .put(path)
    .set("Cookie", owner.cookie)
    .set("x-csrf-token", owner.csrf)
    .send(body);
}

function ownerDelete(owner: OwnerSession, path: string) {
  return request(app)
    .delete(path)
    .set("Cookie", owner.cookie)
    .set("x-csrf-token", owner.csrf);
}

function activityPath(id?: string): string {
  return id === undefined ? "/api/owner/learning-activities" : `/api/owner/learning-activities/${id}`;
}

function milestonePath(id?: string): string {
  return id === undefined ? "/api/owner/learning-milestones" : `/api/owner/learning-milestones/${id}`;
}

function createActivityBody(overrides: Record<string, unknown> = {}) {
  return {
    title: "Study session",
    activityType: "study",
    startAt: "2025-03-01T10:00:00Z",
    endAt: "2025-03-01T11:00:00Z",
    timezone: "UTC",
    completed: false,
    ...overrides,
  };
}

beforeAll(async () => {
  const dbName = process.env.LEARNING_TEST_DB_NAME
    ?? `qm-learning-${process.pid}-${randomUUID().replace(/-/g, "")}`;
  await mongoose.connect(env.MONGODB_URI, { dbName });
  await Promise.all([
    UserModel.init(),
    TenantModel.init(),
    SessionModel.init(),
    ProfileModel.init(),
    SkillModel.init(),
    GoalModel.init(),
    AchievementModel.init(),
    LearningActivityModel.init(),
    LearningMilestoneModel.init(),
    LearningSettingsModel.init(),
  ]);
});

afterEach(async () => {
  await Promise.all([
    SessionModel.deleteMany({}),
    TenantModel.deleteMany({}),
    UserModel.deleteMany({}),
    ProfileModel.deleteMany({}),
    SkillModel.deleteMany({}),
    GoalModel.deleteMany({}),
    AchievementModel.deleteMany({}),
    LearningActivityModel.deleteMany({}),
    LearningMilestoneModel.deleteMany({}),
    LearningSettingsModel.deleteMany({}),
  ]);
});

afterAll(async () => {
  await mongoose.disconnect();
});

describe("learning owner APIs", () => {
  it("supports activity and milestone CRUD, filters, validation, skill status, and goal progress notes", async () => {
    const owner = await createOwnerSession();
    const skill = await ownerPost(owner, "/api/owner/skills", {
      name: "TypeScript",
    }).expect(201);
    const skillId = skill.body.data.id as string;
    const practicedAt = "2025-03-01T12:00:00+05:30";

    const status = await ownerPatch(owner, `/api/owner/skills/${skillId}/status`, {
      status: "practicing",
      lastPracticedAt: practicedAt,
      reviewAfterDays: 30,
    }).expect(200);
    expect(status.body.data).toMatchObject({
      status: "practicing",
      lastPracticedAt: new Date(practicedAt).toISOString(),
      reviewAfterDays: 30,
    });

    const activity = await ownerPost(owner, activityPath(), {
      ...createActivityBody(),
      skillId,
      privateNotes: "Owner-only session notes",
      durationMinutes: 45,
    }).expect(201);
    const activityId = activity.body.data.id as string;
    expect(activity.body.data.durationMinutes).toBe(45);
    expect(await LearningActivityModel.findById(activityId).then((value) =>
      value?.startAt.toISOString())).toBe("2025-03-01T10:00:00.000Z");
    const filtered = await ownerGet(
      owner,
      `${activityPath()}?from=2025-03-01T00%3A00%3A00Z&to=2025-03-02T00%3A00%3A00Z&type=study&completed=false`,
    ).expect(200);
    expect(filtered.body.data.map((item: { id: string }) => item.id)).toEqual([activityId]);
    await ownerGet(owner, activityPath(activityId)).expect(200);
    const updatedActivity = await ownerPatch(owner, activityPath(activityId), {
      completed: true,
      publicSummary: "Reviewed TypeScript generics.",
    }).expect(200);
    expect(updatedActivity.body.data.completed).toBe(true);
    expect(updatedActivity.body.data.publicSummary).toBe("Reviewed TypeScript generics.");
    await ownerDelete(owner, activityPath(activityId)).expect(200);
    await ownerGet(owner, activityPath(activityId)).expect(404);

    const invalidActivity = await ownerPost(owner, activityPath(), createActivityBody({
      timezone: "Mars/Olympus_Mons",
    })).expect(400);
    expect(invalidActivity.body.error.fields).toHaveProperty("timezone");
    const invalidRange = await ownerPost(owner, activityPath(), createActivityBody({
      endAt: "2025-03-01T09:00:00Z",
    })).expect(400);
    expect(invalidRange.body.error.fields).toHaveProperty("endAt");
    await ownerGet(owner, `${activityPath()}?completed=maybe`).expect(400);

    const achievement = await ownerPost(owner, "/api/owner/achievements", {
      title: "Course certificate",
      type: "certificate",
    }).expect(201);
    const milestone = await ownerPost(owner, milestonePath(), {
      title: "Complete TypeScript course",
      provider: "Example Academy",
      status: "in_progress",
      startedAt: "2025-02-01T00:00:00Z",
      notes: "Private learning milestone notes",
      publicSummary: "Studying TypeScript fundamentals.",
      relatedSkillIds: [skillId],
      achievementId: achievement.body.data.id,
    }).expect(201);
    const milestoneId = milestone.body.data.id as string;
    await ownerGet(owner, milestonePath()).expect(200);
    await ownerGet(owner, milestonePath(milestoneId)).expect(200);
    const updatedMilestone = await ownerPatch(owner, milestonePath(milestoneId), {
      status: "completed",
      completedAt: "2025-03-02T00:00:00Z",
    }).expect(200);
    expect(updatedMilestone.body.data.status).toBe("completed");
    await ownerDelete(owner, milestonePath(milestoneId)).expect(200);

    const goal = await ownerPost(owner, "/api/owner/goals", {
      title: "Learn TypeScript",
      horizon: "short",
      progressNotes: ["Completed the first module."],
    }).expect(201);
    const goalUpdate = await ownerPatch(owner, `/api/owner/goals/${goal.body.data.id}`, {
      progressNotes: ["Completed the first module.", "Practiced generics."],
    }).expect(200);
    expect(goalUpdate.body.data.progressNotes).toHaveLength(2);

    const otherOwner = await createOwnerSession();
    await ownerGet(otherOwner, activityPath(activityId)).expect(404);
    await ownerGet(otherOwner, milestonePath(milestoneId)).expect(404);
  });
});

describe("learning calendar", () => {
  it("reads and updates the tenant timezone, validates IANA values, and uses it as the calendar default", async () => {
    const owner = await createOwnerSession();
    expect((await ownerGet(owner, "/api/owner/learning-timezone").expect(200)).body.data.timezone).toBe("UTC");
    await ownerPut(owner, "/api/owner/learning-timezone", { timezone: "Asia/Kolkata" }).expect(200);
    expect((await ownerGet(owner, "/api/owner/learning-timezone").expect(200)).body.data.timezone).toBe("Asia/Kolkata");
    const calendar = await ownerGet(owner, "/api/owner/learning-calendar?month=2025-10").expect(200);
    expect(calendar.body.data.timezone).toBe("Asia/Kolkata");
    await ownerPut(owner, "/api/owner/learning-timezone", { timezone: "Mars/Olympus_Mons" }).expect(400);
    const otherOwner = await createOwnerSession();
    expect((await ownerGet(otherOwner, "/api/owner/learning-timezone").expect(200)).body.data.timezone).toBe("UTC");
  });

  it("returns the complete month when the first day falls mid-week", async () => {
    const owner = await createOwnerSession();
    const calendar = await ownerGet(
      owner,
      "/api/owner/learning-calendar?month=2025-10&tz=UTC",
    ).expect(200);

    expect(new Date("2025-10-01T00:00:00Z").getUTCDay()).toBe(3);
    expect(calendar.body.data.days).toHaveLength(31);
    expect(calendar.body.data.days[0].date).toBe("2025-10-01");
    expect(calendar.body.data.days[30].date).toBe("2025-10-31");
  });

  it("buckets a December 31 late-night event into the correct local day in different timezones", async () => {
    const owner = await createOwnerSession();
    const activity = await ownerPost(owner, activityPath(), createActivityBody({
      title: "Year boundary practice",
      startAt: "2024-12-31T23:30:00-08:00",
      endAt: "2025-01-01T00:30:00-08:00",
      timezone: "America/Los_Angeles",
    })).expect(201);

    const losAngeles = await ownerGet(
      owner,
      "/api/owner/learning-calendar?month=2024-12&tz=America%2FLos_Angeles",
    ).expect(200);
    const losAngelesDay = losAngeles.body.data.days.find(
      (day: { date: string }) => day.date === "2024-12-31",
    );
    expect(losAngelesDay.events[0].id).toBe(activity.body.data.id);

    const utc = await ownerGet(
      owner,
      "/api/owner/learning-calendar?month=2025-01&tz=UTC",
    ).expect(200);
    const utcDay = utc.body.data.days.find((day: { date: string }) => day.date === "2025-01-01");
    expect(utcDay.events[0].id).toBe(activity.body.data.id);
  });

  it("handles a DST transition, preserves all-day dates, and returns a month starting mid-week", async () => {
    const owner = await createOwnerSession();
    const dst = await ownerPost(owner, activityPath(), createActivityBody({
      title: "DST transition practice",
      startAt: "2025-03-09T01:30:00-08:00",
      endAt: "2025-03-09T03:30:00-07:00",
      timezone: "America/Los_Angeles",
    })).expect(201);
    expect(dst.body.data.durationMinutes).toBe(60);

    const allDay = await ownerPost(owner, activityPath(), createActivityBody({
      title: "All-day study",
      startAt: "2025-03-09T00:00:00+14:00",
      endAt: "2025-03-10T00:00:00+14:00",
      allDay: true,
      timezone: "Pacific/Kiritimati",
    })).expect(201);

    const calendar = await ownerGet(
      owner,
      "/api/owner/learning-calendar?month=2025-03&tz=UTC",
    ).expect(200);
    const marchNinth = calendar.body.data.days.find(
      (day: { date: string }) => day.date === "2025-03-09",
    );
    expect(marchNinth.events.map((event: { id: string }) => event.id)).toContain(dst.body.data.id);
    expect(marchNinth.events.map((event: { id: string }) => event.id)).toContain(allDay.body.data.id);
    expect(calendar.body.data.days.find((day: { date: string }) => day.date === "2025-03-08")
      .events.map((event: { id: string }) => event.id)).not.toContain(allDay.body.data.id);
    expect(calendar.body.data.days).toHaveLength(31);
    expect(calendar.body.data.days[0].date).toBe("2025-03-01");
    expect(calendar.body.data.timezone).toBe("UTC");
  });
});

describe("public learning privacy", () => {
  it("returns public summaries only and never serializes private learning notes", async () => {
    const owner = await createOwnerSession();
    const privateActivityNote = "PRIVATE_ACTIVITY_NOTE_8d72a";
    const privateMilestoneNote = "PRIVATE_MILESTONE_NOTE_19bc4";
    await ProfileModel.create({
      tenantId: owner.tenantId,
      fullName: "Learning Owner",
      publishState: "published",
    });
    const skill = await ownerPost(owner, "/api/owner/skills", {
      name: "Privacy test skill",
    }).expect(201);
    const achievement = await ownerPost(owner, "/api/owner/achievements", {
      title: "Privacy test certificate",
      type: "certificate",
    }).expect(201);
    await ownerPost(owner, activityPath(), createActivityBody({
      title: "Public activity",
      visibility: "public",
      publicSummary: "A public summary.",
      privateNotes: privateActivityNote,
      skillId: skill.body.data.id,
    })).expect(201);
    await ownerPost(owner, activityPath(), createActivityBody({
      title: "Private activity",
      visibility: "private",
      privateNotes: "PRIVATE_ACTIVITY_VISIBILITY_24d1",
    })).expect(201);
    await ownerPost(owner, milestonePath(), {
      title: "Public milestone",
      status: "completed",
      completedAt: "2025-03-01T00:00:00Z",
      visibility: "public",
      publicSummary: "A public milestone summary.",
      notes: privateMilestoneNote,
      relatedSkillIds: [skill.body.data.id],
      achievementId: achievement.body.data.id,
    }).expect(201);
    await ownerPost(owner, milestonePath(), {
      title: "Private milestone",
      visibility: "private",
      notes: "PRIVATE_MILESTONE_VISIBILITY_6b02f",
    }).expect(201);
    const goal = await ownerPost(owner, "/api/owner/goals", {
      title: "Public goal",
      horizon: "short",
      publishState: "published",
      progressNotes: ["PRIVATE_GOAL_PROGRESS_41c8e"],
    }).expect(201);
    await ownerPatch(owner, `/api/owner/goals/${goal.body.data.id}/publish`, {
      publishState: "published",
    }).expect(200);

    const publicResponses = await Promise.all([
      request(app).get(`/api/public/${owner.slug}/learning`).expect(200),
      request(app).get(`/api/public/${owner.slug}/learning-milestones`).expect(200),
      request(app).get(`/api/public/${owner.slug}/profile`).expect(200),
      request(app).get(`/api/public/${owner.slug}/projects`).expect(200),
      request(app).get(`/api/public/${owner.slug}/skills`).expect(200),
      request(app).get(`/api/public/${owner.slug}/achievements`).expect(200),
      request(app).get(`/api/public/${owner.slug}/career`).expect(200),
      request(app).get(`/api/public/${owner.slug}/goals`).expect(200),
    ]);
    const serialized = JSON.stringify(publicResponses.map((response) => response.body));
    expect(serialized).not.toContain(privateActivityNote);
    expect(serialized).not.toContain(privateMilestoneNote);
    expect(serialized).not.toContain("PRIVATE_ACTIVITY_VISIBILITY_24d1");
    expect(serialized).not.toContain("PRIVATE_MILESTONE_VISIBILITY_6b02f");
    expect(serialized).not.toContain("PRIVATE_GOAL_PROGRESS_41c8e");

    const learning = publicResponses[0].body.data;
    expect(learning.activities).toHaveLength(1);
    expect(learning.milestones).toHaveLength(1);
    expect(publicResponses[1].body.data).toHaveLength(1);
    expect(JSON.stringify(publicResponses[1].body)).not.toContain(privateMilestoneNote);
    expect(learning.activities[0].publicSummary).toBe("A public summary.");
    expect(learning.milestones[0].publicSummary).toBe("A public milestone summary.");
    expect(learning.activities[0]).not.toHaveProperty("id");
    expect(learning.activities[0]).not.toHaveProperty("privateNotes");
    expect(learning.activities[0]).not.toHaveProperty("skillId");
    expect(learning.milestones[0]).not.toHaveProperty("id");
    expect(learning.milestones[0]).not.toHaveProperty("notes");
    expect(learning.milestones[0]).not.toHaveProperty("relatedSkillIds");
    expect(learning.milestones[0]).not.toHaveProperty("achievementId");
  });
});

describe("learning tenant isolation", () => {
  it("isolates learning activities and milestones across tenants", async () => {
    await assertTenantIsolation(tenantModelIsolationResource({
      model: LearningActivityModel,
      build: (value) => ({
        title: value,
        activityType: "study" as const,
        startAt: new Date("2025-01-01T10:00:00.000Z"),
        endAt: new Date("2025-01-01T11:00:00.000Z"),
        timezone: "UTC",
        durationMinutes: 60,
        privateNotes: value,
      }),
      getValue: (document) => document.privateNotes ?? "",
      update: (value) => ({ privateNotes: value }),
    }));
    await assertTenantIsolation(tenantModelIsolationResource({
      model: LearningMilestoneModel,
      build: (value) => ({
        title: value,
        notes: value,
      }),
      getValue: (document) => document.notes ?? "",
      update: (value) => ({ notes: value }),
    }));
    await assertTenantIsolation(tenantModelIsolationResource({
      model: LearningSettingsModel,
      build: (value) => ({ timezone: value }),
      getValue: (document) => document.timezone,
      update: (value) => ({ timezone: value }),
    }));
  });
});
