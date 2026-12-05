/* eslint-disable @typescript-eslint/no-explicit-any */
import { randomUUID } from "node:crypto";
import mongoose, { Types } from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import app from "../app.js";
import { env } from "../config/env.js";
import { ApplicationStatusEventModel, InterviewModel, JobApplicationModel, OfferModel, ReminderModel } from "../models/job-tracker.js";
import { SessionModel } from "../models/session.js";
import { TenantModel } from "../models/tenant.js";
import { UserModel } from "../models/user.js";
import { assertTenantIsolation } from "./helpers/assert-tenant-isolation.js";
import { tenantModelIsolationResource } from "./helpers/tenant-model-isolation.js";
import { createCsrfToken, createOpaqueToken, hashToken } from "../utils/tokens.js";

interface Owner { cookie: string; csrf: string; tenantId: Types.ObjectId }
async function createOwner(): Promise<Owner> {
  const suffix = randomUUID().replace(/-/g, "").slice(0, 16); const user = await UserModel.create({ email: `jobs-${suffix}@example.test`, passwordHash: "test-only-hash", isVerified: true });
  const tenant = await TenantModel.create({ ownerId: user._id, slug: `jobs-${suffix}`, displayName: "Job Tracker" }); const token = createOpaqueToken(); const csrf = createCsrfToken();
  await SessionModel.create({ sessionIdHash: hashToken(token), userId: user._id, tenantId: tenant._id, expiresAt: new Date(Date.now() + 3600000), tokenVersion: user.tokenVersion });
  return { cookie: `qm_session=${token}; qm_csrf=${csrf}`, csrf, tenantId: tenant._id };
}
const get = (owner: Owner, path: string) => request(app).get(path).set("Cookie", owner.cookie);
const post = (owner: Owner, path: string, body?: object) => request(app).post(path).set("Cookie", owner.cookie).set("x-csrf-token", owner.csrf).send(body ?? {});
const patch = (owner: Owner, path: string, body: object) => request(app).patch(path).set("Cookie", owner.cookie).set("x-csrf-token", owner.csrf).send(body);

beforeAll(async () => { await mongoose.connect(env.MONGODB_URI, { dbName: `qm-jobs-${process.pid}-${randomUUID().replace(/-/g, "")}` }); await Promise.all([UserModel.init(), TenantModel.init(), SessionModel.init(), JobApplicationModel.init(), ApplicationStatusEventModel.init(), InterviewModel.init(), OfferModel.init(), ReminderModel.init()]); });
afterEach(async () => { await Promise.all([SessionModel.deleteMany({}), TenantModel.deleteMany({}), UserModel.deleteMany({}), JobApplicationModel.deleteMany({}), ApplicationStatusEventModel.deleteMany({}), InterviewModel.deleteMany({}), OfferModel.deleteMany({}), ReminderModel.deleteMany({})]); });
afterAll(async () => { await mongoose.disconnect(); });

describe("private job and interview tracker", () => {
  it("requires owner authentication and keeps job paths under /api/owner", async () => {
    await request(app).get("/api/owner/job-applications").expect(401).expect((res) => expect(res.body.error.code).toBe("UNAUTHENTICATED"));
    await request(app).get("/api/public/job-applications").expect(404);
  });
  it("enforces status transitions, appliedAt, explicit reopen, and status history", async () => {
    const owner = await createOwner(); const created = await post(owner, "/api/owner/job-applications", { company: "Example", roleTitle: "Engineer", source: "other" }).expect(201); const id = created.body.data.id;
    await patch(owner, `/api/owner/job-applications/${id}/status`, { status: "offer" }).expect(422).expect((res) => expect(res.body.error.message).toContain("Allowed: preparing, applied, withdrawn"));
    await patch(owner, `/api/owner/job-applications/${id}/status`, { status: "applied" }).expect(422);
    await patch(owner, `/api/owner/job-applications/${id}/status`, { status: "applied", appliedAt: new Date().toISOString() }).expect(200);
    await patch(owner, `/api/owner/job-applications/${id}/status`, { status: "rejected" }).expect(200);
    await post(owner, `/api/owner/job-applications/${id}/reopen`).expect(200);
    const history = await get(owner, `/api/owner/job-applications/${id}/status-history`).expect(200); expect(history.body.data.map((e: { to: string }) => e.to)).toEqual(["applied", "rejected", "saved"]);
  });
  it("stores UTC interview instants and the submitted IANA timezone", async () => {
    const owner = await createOwner(); const created = await post(owner, "/api/owner/job-applications", { company: "Example", roleTitle: "Engineer", source: "other" }).expect(201);
    const scheduledAt = "2027-01-02T15:00:00.000Z"; const response = await post(owner, `/api/owner/job-applications/${created.body.data.id}/interviews`, { round: "First", format: "video", scheduledAt, timezone: "Asia/Kolkata" }).expect(201);
    expect(response.body.data.scheduledAt).toBe(scheduledAt); expect(response.body.data.timezone).toBe("Asia/Kolkata");
  });
  it("protects spreadsheet cells from formula injection and can omit notes", async () => {
    const owner = await createOwner(); await post(owner, "/api/owner/job-applications", { company: "=HYPERLINK(\"https://bad.test\")", roleTitle: "+cmd", source: "other", privateNotes: "private" }).expect(201);
    const response = await get(owner, "/api/owner/job-applications/export.csv").expect(200); expect(response.text).toContain("'=HYPERLINK"); expect(response.text).toContain("'+cmd"); expect(response.text).not.toContain("private");
  });
  it("enforces tenant isolation for applications, interviews, offers, and reminders", async () => {
    await assertTenantIsolation(tenantModelIsolationResource({ model: JobApplicationModel, build: (value) => ({ company: value, roleTitle: "test", source: "other" as const, status: "saved" as const, priority: "medium" as const }), getValue: (doc) => doc.company, update: (value) => ({ company: value }) }));
    const tenantId = new Types.ObjectId(); const appRecord = await JobApplicationModel.create({ tenantId, company: "c", roleTitle: "r", source: "other", status: "saved", priority: "medium" });
    const resources: any[] = [
      [InterviewModel, (value: string) => ({ round: value, format: "video" as const, scheduledAt: new Date(), timezone: "UTC", preparation: [], outcome: "pending" as const }), (doc: any) => doc.round, (value: string) => ({ round: value })],
      [OfferModel, (value: string) => ({ offerDate: new Date(), decision: "pending" as const, notes: value }), (doc: any) => doc.notes, (value: string) => ({ notes: value })],
      [ReminderModel, (value: string) => ({ kind: "follow_up" as const, remindAt: new Date(), dedupeKey: value }), (doc: any) => doc.dedupeKey, (value: string) => ({ dedupeKey: value })],
    ];
    for (const [model, build, getValue, update] of resources) await assertTenantIsolation(tenantModelIsolationResource({ model, build: (value: string) => ({ ...build(value), applicationId: appRecord._id }), getValue, update }));
  });
});
