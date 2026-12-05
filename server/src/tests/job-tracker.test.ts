/* eslint-disable @typescript-eslint/no-explicit-any */
import { randomUUID } from "node:crypto";
import mongoose, { Types } from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import app, { OWNER_API_PREFIX } from "../app.js";
import ownerRouter from "../routes/owner.routes.js";
import ownerJobTrackerRouter from "../routes/owner-job-tracker.routes.js";
import publicRouter from "../routes/public.routes.js";
import { jobStatusTransitions } from "../../../shared/job-tracker.js";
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
type HttpMethod = "get" | "post" | "patch" | "delete";
function unauthenticatedRequest(method: HttpMethod, path: string) {
  const req = request(app);
  const csrf = createCsrfToken();
  const test = method === "get"
    ? req.get(path)
    : method === "post"
      ? req.post(path)
      : method === "patch"
        ? req.patch(path)
        : req.delete(path);
  return test.set("Cookie", `qm_csrf=${csrf}`).set("x-csrf-token", csrf);
}

interface RouterLayer {
  route?: { path?: string | string[] };
  handle?: unknown;
}

function routerLayers(router: unknown): RouterLayer[] | undefined {
  if ((typeof router !== "object" && typeof router !== "function") || router === null) {
    return undefined;
  }
  const stack: unknown = Reflect.get(router, "stack");
  return Array.isArray(stack) ? stack as RouterLayer[] : undefined;
}

function collectRoutePaths(router: unknown): string[] {
  const layers = routerLayers(router);
  if (!layers) {
    throw new Error("Express router stack is unavailable");
  }
  return layers.flatMap((layer) => {
    const path = layer.route?.path;
    const ownPaths = typeof path === "string" ? [path] : Array.isArray(path) ? path : [];
    const childLayers = routerLayers(layer.handle);
    const childPaths = childLayers ? collectRoutePaths(layer.handle) : [];
    return [...ownPaths, ...childPaths];
  });
}

function containsRouter(parent: unknown, target: unknown): boolean {
  const layers = routerLayers(parent);
  return Boolean(layers?.some((layer) =>
    layer.handle === target || (routerLayers(layer.handle) && containsRouter(layer.handle, target)),
  ));
}

beforeAll(async () => { await mongoose.connect(env.MONGODB_URI, { dbName: `qm-jobs-${process.pid}-${randomUUID().replace(/-/g, "")}` }); await Promise.all([UserModel.init(), TenantModel.init(), SessionModel.init(), JobApplicationModel.init(), ApplicationStatusEventModel.init(), InterviewModel.init(), OfferModel.init(), ReminderModel.init()]); });
afterEach(async () => { await Promise.all([SessionModel.deleteMany({}), TenantModel.deleteMany({}), UserModel.deleteMany({}), JobApplicationModel.deleteMany({}), ApplicationStatusEventModel.deleteMany({}), InterviewModel.deleteMany({}), OfferModel.deleteMany({}), ReminderModel.deleteMany({})]); });
afterAll(async () => { await mongoose.disconnect(); });

describe("private job and interview tracker", () => {
  it("requires owner authentication and keeps job paths under /api/owner", async () => {
    const root = "/api/owner/job-applications";
    const id = "000000000000000000000000";
    const privateRoutes = [
      ["get", root],
      ["post", root],
      ["get", `${root}/summary`],
      ["get", `${root}/upcoming`],
      ["get", `${root}/export.csv`],
      ["get", `${root}/${id}`],
      ["patch", `${root}/${id}`],
      ["delete", `${root}/${id}`],
      ["patch", `${root}/${id}/status`],
      ["get", `${root}/${id}/status-history`],
      ["post", `${root}/${id}/reopen`],
      ["post", `${root}/${id}/archive`],
      ...(["interviews", "offers", "reminders"] as const).flatMap((resource) => [
        ["get", `${root}/${id}/${resource}`],
        ["post", `${root}/${id}/${resource}`],
        ["patch", `${root}/${id}/${resource}/${id}`],
        ["delete", `${root}/${id}/${resource}/${id}`],
      ]),
    ];
    for (const [method, path] of privateRoutes) {
      await unauthenticatedRequest(method as HttpMethod, path).send({}).expect(401).expect((res) => {
        expect(res.body.error.code).toBe("UNAUTHENTICATED");
      });
    }

    const jobPaths = collectRoutePaths(ownerJobTrackerRouter)
      .filter((path) => /(job|interview|offer)/i.test(path));
    const appRoutes = routerLayers(Reflect.get(app, "router"));
    expect(OWNER_API_PREFIX).toBe("/api/owner");
    expect(jobPaths.length).toBeGreaterThan(0);
    expect(jobPaths.every((path) => path.startsWith("/job-applications"))).toBe(true);
    expect(containsRouter(ownerRouter, ownerJobTrackerRouter)).toBe(true);
    expect(containsRouter(publicRouter, ownerJobTrackerRouter)).toBe(false);
    expect(appRoutes?.some((layer) => layer.handle === ownerRouter)).toBe(true);
    expect(appRoutes?.some((layer) => layer.handle === publicRouter)).toBe(true);
    expect(appRoutes?.some((layer) => layer.handle === ownerJobTrackerRouter)).toBe(false);
    await request(app).get("/api/public/job-applications").expect(404);
  });

  it("rejects skipped initial statuses and preserves the complete transition matrix", async () => {
    expect(jobStatusTransitions).toEqual({
      saved: ["preparing", "applied", "withdrawn"],
      preparing: ["applied", "withdrawn"],
      applied: ["screening", "interviewing", "assessment", "rejected", "withdrawn"],
      screening: ["interviewing", "assessment", "rejected", "withdrawn"],
      interviewing: ["assessment", "offer", "rejected", "withdrawn"],
      assessment: ["interviewing", "offer", "rejected", "withdrawn"],
      offer: ["rejected", "withdrawn"],
      rejected: [],
      withdrawn: [],
    });
    const owner = await createOwner();
    await post(owner, "/api/owner/job-applications", {
      company: "Example",
      roleTitle: "Engineer",
      source: "other",
      status: "offer",
    }).expect(422).expect((res) => {
      expect(res.body.error.message).toContain("Allowed: saved, preparing, applied, withdrawn");
    });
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
  it("enforces every allowed and disallowed status transition through the route", async () => {
    const owner = await createOwner();
    const created = await post(owner, "/api/owner/job-applications", {
      company: "Example",
      roleTitle: "Engineer",
      source: "other",
    }).expect(201);
    const id = created.body.data.id;
    const statuses = Object.keys(jobStatusTransitions) as Array<keyof typeof jobStatusTransitions>;
    const previousTrustProxy = app.get("trust proxy");
    app.set("trust proxy", true);
    try {
      for (let fromIndex = 0; fromIndex < statuses.length; fromIndex += 1) {
        const from = statuses[fromIndex];
        for (let toIndex = 0; toIndex < statuses.length; toIndex += 1) {
          const to = statuses[toIndex];
          await JobApplicationModel.updateOne(
            { _id: id, tenantId: owner.tenantId },
            { $set: { status: from, ...(from === "applied" ? { appliedAt: new Date() } : {}) } },
          );
          const isAllowed = jobStatusTransitions[from].some((status) => status === to);
          const csrf = createCsrfToken();
          const response = await request(app)
            .patch(`/api/owner/job-applications/${id}/status`)
            .set("X-Forwarded-For", `10.${fromIndex}.${toIndex}.1`)
            .set("Cookie", `${owner.cookie.split(";")[0]}; qm_csrf=${csrf}`)
            .set("x-csrf-token", csrf)
            .send({
              status: to,
              ...(to === "applied" ? { appliedAt: new Date().toISOString() } : {}),
            })
            .expect(isAllowed ? 200 : 422);
          if (!isAllowed) {
            const expected = from === "rejected" || from === "withdrawn"
              ? "saved (explicit reopen action)"
              : jobStatusTransitions[from].join(", ") || "none";
            expect(response.body.error.message).toContain(`Allowed: ${expected}`);
          }
        }
      }
    } finally {
      app.set("trust proxy", previousTrustProxy);
    }
  });
  it("stores UTC interview instants and the submitted IANA timezone", async () => {
    const owner = await createOwner(); const created = await post(owner, "/api/owner/job-applications", { company: "Example", roleTitle: "Engineer", source: "other" }).expect(201);
    const scheduledAt = "2027-01-02T15:00:00.000Z"; const response = await post(owner, `/api/owner/job-applications/${created.body.data.id}/interviews`, { round: "First", format: "video", scheduledAt, timezone: "Asia/Kolkata" }).expect(201);
    expect(response.body.data.scheduledAt).toBe(scheduledAt); expect(response.body.data.timezone).toBe("Asia/Kolkata");
    await patch(owner, `/api/owner/job-applications/${created.body.data.id}/interviews/${response.body.data.id}`, {
      timezone: "not/a-timezone",
    }).expect(400);
  });
  it("protects spreadsheet cells from formula injection and can omit notes", async () => {
    const owner = await createOwner(); await post(owner, "/api/owner/job-applications", { company: "=HYPERLINK(\"https://bad.test\")", roleTitle: "+cmd", source: "other", location: "-2+3", contactName: "@cmd", privateNotes: "private" }).expect(201);
    const response = await get(owner, "/api/owner/job-applications/export.csv").expect(200); expect(response.text).toContain("'=HYPERLINK"); expect(response.text).toContain("'+cmd"); expect(response.text).toContain("'-2+3"); expect(response.text).toContain("'@cmd"); expect(response.text).not.toContain("private");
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
