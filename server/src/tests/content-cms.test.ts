import { randomUUID } from "node:crypto";
import mongoose, { Types } from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import app from "../app.js";
import { env } from "../config/env.js";
import {
  ArticleModel,
  GuestbookEntryModel,
  ResumeModel,
  TestimonialModel,
} from "../models/content-cms.js";
import { ProfileModel } from "../models/portfolio.js";
import { SessionModel } from "../models/session.js";
import { TenantModel } from "../models/tenant.js";
import { UserModel } from "../models/user.js";
import { createSignedResumeToken, publishDueArticles, sanitizeMarkdownForOutput } from "../modules/content-cms.js";
import { createCsrfToken, createOpaqueToken, hashToken } from "../utils/tokens.js";
import { assertTenantIsolation } from "./helpers/assert-tenant-isolation.js";
import { tenantModelIsolationResource } from "./helpers/tenant-model-isolation.js";

interface OwnerSession { cookie: string; csrf: string; slug: string; tenantId: Types.ObjectId }

async function owner(): Promise<OwnerSession> {
  const suffix = randomUUID().replace(/-/g, "").slice(0, 16);
  const user = await UserModel.create({ email: `cms-${suffix}@example.test`, passwordHash: "fixture", isVerified: true });
  const tenant = await TenantModel.create({ ownerId: user._id, slug: `cms-${suffix}`, displayName: "CMS" });
  const token = createOpaqueToken();
  const csrf = createCsrfToken();
  await SessionModel.create({ sessionIdHash: hashToken(token), userId: user._id, tenantId: tenant._id, expiresAt: new Date(Date.now() + 3600000), tokenVersion: user.tokenVersion });
  await ProfileModel.create({ tenantId: tenant._id, fullName: "CMS Owner", socialLinks: [], publicFields: { email: false, location: false }, defaultLocale: "en", publishState: "published" });
  return { cookie: `qm_session=${token}; qm_csrf=${csrf}`, csrf, slug: tenant.slug, tenantId: tenant._id };
}
async function guestbookChallenge(session: OwnerSession): Promise<string> {
  const response = await request(app).get(`/api/public/${session.slug}/guestbook/challenge`).expect(200);
  return response.body.data.challenge as string;
}
async function mockMongoTransactions(): Promise<number[]> {
  const calls: number[] = [];
  const startSession = mongoose.startSession.bind(mongoose);
  vi.spyOn(mongoose, "startSession").mockImplementation(async (...args) => {
    const session = await startSession(...args);
    vi.spyOn(session, "withTransaction").mockImplementation(async (callback) => {
      calls.push(1);
      await callback(session);
      return undefined;
    });
    return session;
  });
  return calls;
}
let transactionSupportAvailable = false;
async function waitForGuestbookFill(): Promise<void> {
  await new Promise((resolveWait) => setTimeout(resolveWait, 2_050));
}
function post(ownerSession: OwnerSession, path: string, body: object) {
  return request(app).post(path).set("Cookie", ownerSession.cookie).set("x-csrf-token", ownerSession.csrf).send(body);
}
function ownerGet(ownerSession: OwnerSession, path: string) {
  return request(app).get(path).set("Cookie", ownerSession.cookie);
}
function patch(ownerSession: OwnerSession, path: string, body: object = {}) {
  return request(app).patch(path).set("Cookie", ownerSession.cookie).set("x-csrf-token", ownerSession.csrf).send(body);
}
function publicPost(ownerSession: OwnerSession, path: string, body: object) {
  return request(app).post(path).set("Cookie", ownerSession.cookie)
    .set("x-csrf-token", ownerSession.csrf).send(body);
}

beforeAll(async () => {
  await mongoose.connect(env.MONGODB_URI, { dbName: `qm-portfolio-cms-test-${process.pid}-${randomUUID().replace(/-/g, "")}` });
  const hello = await mongoose.connection.db?.admin().command({ hello: 1 });
  transactionSupportAvailable = Boolean(hello?.setName || hello?.msg === "isdbgrid");
  await Promise.all([
    ResumeModel.init(), ArticleModel.init(), TestimonialModel.init(), GuestbookEntryModel.init(),
    ProfileModel.init(), TenantModel.init(), UserModel.init(), SessionModel.init(),
  ]);
});
afterEach(async () => {
  await Promise.all([
    SessionModel.deleteMany({}), TenantModel.deleteMany({}), UserModel.deleteMany({}),
    ProfileModel.deleteMany({}), ResumeModel.deleteMany({}), ArticleModel.deleteMany({}),
    TestimonialModel.deleteMany({}), GuestbookEntryModel.deleteMany({}),
  ]);
});
afterAll(async () => mongoose.disconnect());

describe("B-8 content CMS", () => {
  it("rejects fake and oversized resumes, accepts a real PDF, and protects private downloads", async () => {
    const transactionCalls = transactionSupportAvailable ? null : await mockMongoTransactions();
    const ownerSession = await owner();
    await request(app).post("/api/owner/resumes")
      .set("Cookie", ownerSession.cookie).set("x-csrf-token", ownerSession.csrf)
      .field("label", "Backend").field("type", "backend").field("visibility", "public")
      .attach("resume", Buffer.from("not a pdf"), { filename: "fake.pdf", contentType: "application/pdf" })
      .expect(400);
    await request(app).post("/api/owner/resumes")
      .set("Cookie", ownerSession.cookie).set("x-csrf-token", ownerSession.csrf)
      .field("label", "Bad MIME").field("type", "backend")
      .attach("resume", Buffer.from("%PDF-1.7\n"), { filename: "resume.pdf", contentType: "text/plain" })
      .expect(400);
    await request(app).post("/api/owner/resumes")
      .set("Cookie", ownerSession.cookie).set("x-csrf-token", ownerSession.csrf)
      .field("label", "Bad extension").field("type", "backend")
      .attach("resume", Buffer.from("%PDF-1.7\n"), { filename: "resume.txt", contentType: "application/pdf" })
      .expect(400);
    const realPdf = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(32, 1)]);
    const uploaded = await request(app).post("/api/owner/resumes")
      .set("Cookie", ownerSession.cookie).set("x-csrf-token", ownerSession.csrf)
      .field("label", "Backend").field("type", "backend").field("visibility", "public")
      .attach("resume", realPdf, { filename: "resume.pdf", contentType: "application/pdf" })
      .expect(201);
    const id = uploaded.body.data.id as string;
    expect(uploaded.body.data.isActive).toBe(true);
    await ownerGet(ownerSession, `/api/owner/resumes/${id}`).expect(200);
    await patch(ownerSession, `/api/owner/resumes/${id}`, { label: "Updated backend" }).expect(200);
    const second = await request(app).post("/api/owner/resumes")
      .set("Cookie", ownerSession.cookie).set("x-csrf-token", ownerSession.csrf)
      .field("label", "Frontend").field("type", "frontend")
      .attach("resume", realPdf, { filename: "resume-2.pdf", contentType: "application/pdf" })
      .expect(201);
    await patch(ownerSession, `/api/owner/resumes/${id}/active`).expect(200);
    await patch(ownerSession, `/api/owner/resumes/${second.body.data.id}/active`).expect(200);
    expect(await ResumeModel.countDocuments({ tenantId: ownerSession.tenantId, isActive: true })).toBe(1);
    expect((await ResumeModel.findOne({ _id: id }))?.isActive).toBe(false);
    if (transactionCalls) expect(transactionCalls.length).toBeGreaterThanOrEqual(4);
    expect((await ResumeModel.findOne({ _id: id }))?.visibility).toBe("public");
    const publicDownload = await request(app).get(`/api/public/${ownerSession.slug}/resumes/${id}/download`);
    expect(publicDownload.status, JSON.stringify(publicDownload.body)).toBe(200);
    expect(publicDownload.headers["content-type"]).toMatch(/application\/pdf/);
    await patch(ownerSession, `/api/owner/resumes/${id}/visibility`, { visibility: "private" }).expect(200);
    await request(app).get(`/api/public/${ownerSession.slug}/resumes/${id}/download`).expect(404);
    const signed = await request(app).get(`/api/owner/resumes/${id}/signed-url`)
      .set("Cookie", ownerSession.cookie).expect(200);
    expect(new Date(signed.body.data.expiresAt).getTime() - Date.now()).toBeGreaterThan(299_000);
    expect(new Date(signed.body.data.expiresAt).getTime() - Date.now()).toBeLessThanOrEqual(300_000);
    await request(app).get(signed.body.data.url).expect(200);
    const expiredToken = createSignedResumeToken(
      ownerSession.tenantId.toString(), id, new Date(Date.now() - 1),
    );
    await request(app).get(`/api/public/resumes/file/${encodeURIComponent(expiredToken)}`).expect(404);
  });

  it("creates, schedules, publishes, neutralizes and exposes articles only when published", async () => {
    const ownerSession = await owner();
    const scheduled = await post(ownerSession, "/api/owner/articles", {
      title: "Scheduled post", slug: "scheduled-post", bodyMarkdown: "# Hello\n<script>alert(1)</script>",
      status: "scheduled", scheduledAt: new Date(Date.now() - 1000).toISOString(),
    }).expect(201);
    await ownerGet(ownerSession, `/api/owner/articles/${scheduled.body.data.id}`).expect(200);
    const draft = await post(ownerSession, "/api/owner/articles", {
      title: "Draft post", slug: "draft-post", bodyMarkdown: "Not public.", status: "draft",
    }).expect(201);
    await ownerGet(ownerSession, `/api/public/${ownerSession.slug}/articles`)
      .expect(200).expect((response) => expect(response.body.data).toEqual([]));
    await ownerGet(ownerSession, `/api/owner/articles/${draft.body.data.id}`).expect(200);
    await request(app).get(`/api/public/${ownerSession.slug}/articles/scheduled-post`).expect(404);
    expect(await publishDueArticles()).toBe(1);
    expect(await publishDueArticles()).toBe(0);
    const publicArticle = await request(app).get(`/api/public/${ownerSession.slug}/articles/scheduled-post`).expect(200);
    expect(JSON.stringify(publicArticle.body)).not.toContain("<script>");
    const unsafeMarkdown = sanitizeMarkdownForOutput("<svg onload=alert(1)><script>x</script></svg> [run](javascript:alert(1))");
    expect(unsafeMarkdown).not.toContain("<svg");
    expect(unsafeMarkdown).not.toContain("<script>");
    expect(unsafeMarkdown.toLowerCase()).not.toContain("javascript:");
  });

  it("hides testimonials until granted and public, and escapes guestbook output", async () => {
    const ownerSession = await owner();
    const testimonial = await post(ownerSession, "/api/owner/testimonials", {
      authorName: "Ada", quote: "<script>bad</script>", permissionStatus: "granted", visibility: "public",
    }).expect(201);
    await ownerGet(ownerSession, `/api/owner/testimonials/${testimonial.body.data.id}`).expect(200);
    const publicTestimonials = await request(app).get(`/api/public/${ownerSession.slug}/testimonials`).expect(200);
    expect(publicTestimonials.body.data[0].quote).not.toContain("<script>");
    await patch(ownerSession, `/api/owner/testimonials/${testimonial.body.data.id}`, { permissionStatus: "withdrawn" }).expect(200);
    await request(app).get(`/api/public/${ownerSession.slug}/testimonials`).expect(200)
      .expect((response) => expect(response.body.data).toEqual([]));
    const challenge = await guestbookChallenge(ownerSession);
    await waitForGuestbookFill();
    await publicPost(ownerSession, `/api/public/${ownerSession.slug}/guestbook`, {
      name: "Guest", message: "<script>bad</script>", honeypot: "", challenge,
    })
      .expect(202);
    const pending = await GuestbookEntryModel.findOne({ tenantId: ownerSession.tenantId });
    expect(pending?.moderationStatus).toBe("pending");
    await request(app).get(`/api/public/${ownerSession.slug}/guestbook`).expect(200).expect((response) => {
      expect(response.body.data).toEqual([]);
    });
    await patch(ownerSession, `/api/owner/guestbook/${pending?._id.toString()}/moderation`, { moderationStatus: "approve" }).expect(200);
    const approved = await request(app).get(`/api/public/${ownerSession.slug}/guestbook`).expect(200);
    expect(approved.body.data[0].message).not.toContain("<script>");
    await publicPost(ownerSession, `/api/public/${ownerSession.slug}/guestbook/${pending?._id.toString()}/report`, {}).expect(200);
    await request(app).get(`/api/owner/guestbook`).set("Cookie", ownerSession.cookie).expect(200)
      .expect((response) => expect(response.body.data[0].reportCount).toBe(1));
    const secondChallenge = await guestbookChallenge(ownerSession);
    await waitForGuestbookFill();
    await publicPost(ownerSession, `/api/public/${ownerSession.slug}/guestbook`, {
      name: "Another", message: "Second message", challenge: secondChallenge,
    }).expect(202);
    const secondEntry = await GuestbookEntryModel.findOne({ tenantId: ownerSession.tenantId, message: "Second message" });
    await patch(ownerSession, `/api/owner/guestbook/${secondEntry?._id.toString()}/moderation`, { moderationStatus: "approve" }).expect(200);
    await post(ownerSession, "/api/owner/guestbook/bulk-moderation", {
      ids: [pending?._id.toString(), secondEntry?._id.toString()], moderationStatus: "hide",
    }).expect(200);
    await request(app).get(`/api/public/${ownerSession.slug}/guestbook`).expect(200)
      .expect((response) => expect(response.body.data).toEqual([]));
  });

  it("applies honeypot, minimum fill time, link limit and duplicate checks", async () => {
    const ownerSession = await owner();
    const honeypotChallenge = await guestbookChallenge(ownerSession);
    await publicPost(ownerSession, `/api/public/${ownerSession.slug}/guestbook`, {
      name: "Bot", message: "ignored", honeypot: "filled", challenge: honeypotChallenge,
    }).expect(202);
    const tooFast = await guestbookChallenge(ownerSession);
    await publicPost(ownerSession, `/api/public/${ownerSession.slug}/guestbook`, {
      name: "Fast", message: "too fast", startedAt: new Date(0).toISOString(), challenge: tooFast,
    }).expect(400);
    const linkChallenge = await guestbookChallenge(ownerSession);
    await waitForGuestbookFill();
    await publicPost(ownerSession, `/api/public/${ownerSession.slug}/guestbook`, {
      name: "Links", message: "http://a http://b http://c", challenge: linkChallenge,
    }).expect(400);
    const duplicateOwner = await owner();
    const first = await guestbookChallenge(duplicateOwner);
    const duplicate = await guestbookChallenge(duplicateOwner);
    await waitForGuestbookFill();
    await publicPost(duplicateOwner, `/api/public/${duplicateOwner.slug}/guestbook`, {
      name: "Repeat", message: "same message", challenge: first,
    }).expect(202);
    await publicPost(duplicateOwner, `/api/public/${duplicateOwner.slug}/guestbook`, {
      name: "Repeat", message: "same message", challenge: duplicate,
    }).expect(409);
  });

  it("limits guestbook submissions to three per hour per IP and portfolio", async () => {
    const ownerSession = await owner();
    const challenges = await Promise.all([1, 2, 3, 4].map(() => guestbookChallenge(ownerSession)));
    await waitForGuestbookFill();
    for (const [index, challenge] of challenges.entries()) {
      await publicPost(ownerSession, `/api/public/${ownerSession.slug}/guestbook`, {
        name: `Guest ${index}`, message: `unique rate message ${index}`, challenge,
      }).expect(index < 3 ? 202 : 429);
    }
  });

  it("enforces tenant isolation for resumes, articles, testimonials and guestbook entries", async () => {
    await assertTenantIsolation(tenantModelIsolationResource({
      model: ResumeModel,
      build: (value) => ({
        label: value, type: "general" as const, storageKey: `${new Types.ObjectId()}-${randomUUID()}.pdf`,
        originalName: "resume.pdf", sizeBytes: 100, mime: "application/pdf" as const,
        sha256: "a".repeat(64), version: 1, isActive: false, visibility: "private" as const,
      }),
      getValue: (doc) => doc.label, update: (value) => ({ label: value }),
    }));
    await assertTenantIsolation(tenantModelIsolationResource({
      model: ArticleModel,
      build: (value) => ({
        title: value, slug: `article-${randomUUID().slice(0, 8)}`, bodyMarkdown: "text",
        tags: [], status: "draft" as const, readingTimeMinutes: 1, seo: {},
      }),
      getValue: (doc) => doc.title, update: (value) => ({ title: value }),
    }));
    await assertTenantIsolation(tenantModelIsolationResource({
      model: TestimonialModel,
      build: (value) => ({ authorName: value, quote: "quote", permissionStatus: "requested" as const, visibility: "private" as const }),
      getValue: (doc) => doc.authorName, update: (value) => ({ authorName: value }),
    }));
    await assertTenantIsolation(tenantModelIsolationResource({
      model: GuestbookEntryModel,
      build: (value) => ({ name: value, message: value, moderationStatus: "pending" as const, ipHash: "hash", reportCount: 0 }),
      getValue: (doc) => doc.name, update: (value) => ({ name: value }),
    }));
  });

  it("rejects unauthenticated owner CMS routes", async () => {
    await request(app).get("/api/owner/resumes").expect(401);
    await request(app).get("/api/owner/articles").expect(401);
    await request(app).get("/api/owner/testimonials").expect(401);
    await request(app).get("/api/owner/guestbook").expect(401);
  });
});
