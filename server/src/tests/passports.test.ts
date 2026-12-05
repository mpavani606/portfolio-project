import { randomUUID } from "node:crypto";
import mongoose, { Types } from "mongoose";
import sharp from "sharp";
import jsQR from "jsqr";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import app from "../app.js";
import { env } from "../config/env.js";
import { AchievementModel, ProfileModel } from "../models/portfolio.js";
import { CredentialModel, PassportModel } from "../models/passports.js";
import { SessionModel } from "../models/session.js";
import { TenantModel } from "../models/tenant.js";
import { UserModel } from "../models/user.js";
import { assertTenantIsolation } from "./helpers/assert-tenant-isolation.js";
import { tenantModelIsolationResource } from "./helpers/tenant-model-isolation.js";
import { createCsrfToken, createOpaqueToken, hashToken } from "../utils/tokens.js";

const decodeQr = jsQR as unknown as (
  data: Uint8ClampedArray,
  width: number,
  height: number,
) => { data: string } | null;

interface SessionFixture {
  cookie: string;
  csrf: string;
  tenantId: Types.ObjectId;
  slug: string;
}

async function createSession(role: "user" | "superadmin" = "user"): Promise<SessionFixture> {
  const suffix = randomUUID().replace(/-/g, "").slice(0, 16);
  const user = await UserModel.create({
    email: `passport-${suffix}@example.test`,
    passwordHash: "test-only-hash",
    role,
    isVerified: true,
  });
  const tenant = role === "user"
    ? await TenantModel.create({
      ownerId: user._id,
      slug: `passport-${suffix}`,
      displayName: `Passport ${suffix}`,
    })
    : null;
  const sessionToken = createOpaqueToken();
  const csrf = createCsrfToken();
  await SessionModel.create({
    sessionIdHash: hashToken(sessionToken),
    userId: user._id,
    tenantId: tenant?._id ?? null,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    tokenVersion: user.tokenVersion,
  });
  return {
    cookie: `qm_session=${sessionToken}; qm_csrf=${csrf}`,
    csrf,
    tenantId: tenant?._id ?? new Types.ObjectId(),
    slug: tenant?.slug ?? "",
  };
}

function ownerGet(owner: SessionFixture, path: string) {
  return request(app).get(path).set("Cookie", owner.cookie);
}

function ownerPost(owner: SessionFixture, path: string, body: object = {}) {
  return request(app)
    .post(path)
    .set("Cookie", owner.cookie)
    .set("x-csrf-token", owner.csrf)
    .send(body);
}

function ownerPut(owner: SessionFixture, path: string, body: object) {
  return request(app)
    .put(path)
    .set("Cookie", owner.cookie)
    .set("x-csrf-token", owner.csrf)
    .send(body);
}

function ownerPatch(owner: SessionFixture, path: string, body: object) {
  return request(app)
    .patch(path)
    .set("Cookie", owner.cookie)
    .set("x-csrf-token", owner.csrf)
    .send(body);
}

beforeAll(async () => {
  const dbName = process.env.PASSPORT_TEST_DB_NAME
    ?? `qm-passport-${process.pid}-${randomUUID().replace(/-/g, "")}`;
  await mongoose.connect(env.MONGODB_URI, { dbName });
  await Promise.all([
    UserModel.init(),
    TenantModel.init(),
    SessionModel.init(),
    ProfileModel.init(),
    AchievementModel.init(),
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
    AchievementModel.deleteMany({}),
    PassportModel.deleteMany({}),
    CredentialModel.deleteMany({}),
  ]);
});

afterAll(async () => {
  await mongoose.disconnect();
});

describe("developer passport", () => {
  it("requires an authenticated owner for private passport APIs", async () => {
    await request(app).get("/api/owner/passport").expect(401);
    const owner = await createSession();
    const csrfOnlyCookie = `qm_csrf=${owner.csrf}`;
    await request(app)
      .post("/api/owner/passport/disable")
      .set("Cookie", csrfOnlyCookie)
      .set("x-csrf-token", owner.csrf)
      .expect(401);
  });

  it("keeps disabled sections out of public data and generates a decodable URL-only QR", async () => {
    const owner = await createSession();
    const initial = await ownerGet(owner, "/api/owner/passport").expect(200);
    const publicId = initial.body.data.publicId as string;
    expect(publicId).toMatch(/^[A-Za-z0-9_-]{24,64}$/);
    expect(new Set(publicId).size).toBeGreaterThan(8);
    await ownerPut(owner, "/api/owner/passport", {
      visibility: "unlisted",
      sectionVisibility: {
        profile: true,
        certificates: false,
        skills: false,
        techStack: false,
        projects: false,
        learning: false,
        codingProfiles: false,
        github: false,
      },
    }).expect(200);
    await ProfileModel.create({
      tenantId: owner.tenantId,
      fullName: "Public Passport Name",
      contactEmail: "private-passport@example.test",
      publishState: "published",
    });

    const publicResponse = await request(app).get(`/api/public/passports/${publicId}`).expect(200);
    expect(publicResponse.body.data.sections).toEqual({
      profile: {
        fullName: "Public Passport Name",
        headline: null,
        bio: null,
        location: null,
        defaultLocale: "en",
      },
    });
    const serialized = JSON.stringify(publicResponse.body);
    expect(serialized).not.toContain("private-passport@example.test");
    expect(serialized).not.toContain("phone");
    expect(serialized).not.toContain("email");
    expect(serialized).not.toContain("ownerId");
    expect(serialized).not.toContain("tenantId");

    const qr = await request(app).get(`/api/public/passports/${publicId}/qr`).expect(200);
    expect(qr.headers["content-type"]).toContain("image/svg+xml");
    const qrSvg = qr.text ?? qr.body.toString("utf8");
    const rendered = await sharp(Buffer.from(qrSvg)).resize(800, 800).ensureAlpha().raw()
      .toBuffer({ resolveWithObject: true });
    const decoded = decodeQr(
      new Uint8ClampedArray(rendered.data),
      rendered.info.width,
      rendered.info.height,
    );
    expect(decoded?.data).toBe(`http://localhost:5173/passport/${publicId}`);
    expect(decoded?.data).not.toContain("@");
  });

  it("uses the same not-found body for unknown, private, and disabled passports and rotates old links", async () => {
    const owner = await createSession();
    const passport = (await ownerGet(owner, "/api/owner/passport").expect(200)).body.data;
    const unknown = await request(app)
      .get("/api/public/passports/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")
      .expect(404);
    await ownerPut(owner, "/api/owner/passport", {
      visibility: "private",
      sectionVisibility: {
        profile: false,
        certificates: false,
        skills: false,
        techStack: false,
        projects: false,
        learning: false,
        codingProfiles: false,
        github: false,
      },
    }).expect(200);
    const privateResponse = await request(app)
      .get(`/api/public/passports/${passport.publicId}`)
      .expect(404);
    expect(privateResponse.body).toEqual(unknown.body);

    const rotated = await ownerPost(owner, "/api/owner/passport/rotate-id").expect(200);
    expect(rotated.body.data.publicId).not.toBe(passport.publicId);
    const oldLink = await request(app).get(`/api/public/passports/${passport.publicId}`).expect(404);
    expect(oldLink.body).toEqual(unknown.body);

    await ownerPut(owner, "/api/owner/passport", {
      visibility: "public",
      sectionVisibility: {
        profile: false,
        certificates: false,
        skills: false,
        techStack: false,
        projects: false,
        learning: false,
        codingProfiles: false,
        github: false,
      },
    }).expect(200);
    await ownerPost(owner, "/api/owner/passport/disable").expect(200);
    const disabled = await request(app)
      .get(`/api/public/passports/${rotated.body.data.publicId}`)
      .expect(404);
    expect(disabled.body).toEqual(unknown.body);
  });
});

describe("credential verification", () => {
  it("derives link and expiry status and only lets a superadmin verify the issuer", async () => {
    const owner = await createSession();
    const linkCredential = await ownerPost(owner, "/api/owner/credentials", {
      title: "Cloud Fundamentals",
      issuer: "Example Academy",
      verificationUrl: "https://issuer.example/verify/abc123",
    }).expect(201);
    expect(linkCredential.body.data.verificationStatus).toBe("link_provided");

    await ownerPatch(owner, `/api/owner/credentials/${linkCredential.body.data.id}`, {
      verificationStatus: "issuer_verified",
    }).expect(403);

    const admin = await createSession("superadmin");
    const verified = await ownerPost(
      admin,
      `/api/admin/credentials/${linkCredential.body.data.id}/verify`,
      {
        verificationSource: "issuer_portal",
        evidenceNote: "Issuer record matched credential ID.",
      },
    ).expect(200);
    expect(verified.body.data.verificationStatus).toBe("issuer_verified");
    expect(verified.body.data.verifiedAt).toBeTruthy();
    expect(verified.body.data.verificationSource).toBe("issuer_portal");
    const publicVerified = await request(app)
      .get(`/api/public/credentials/${linkCredential.body.data.publicId}`)
      .expect(200);
    expect(publicVerified.body.data.verificationStatus).toBe("issuer_verified");
    expect(publicVerified.body.data).not.toHaveProperty("evidenceNote");
    expect(publicVerified.body.data).not.toHaveProperty("verificationSource");
    expect(JSON.stringify(publicVerified.body)).not.toContain("tenantId");
    expect(JSON.stringify(publicVerified.body)).not.toContain("ownerId");

    await ownerPost(owner, `/api/admin/credentials/${linkCredential.body.data.id}/verify`, {
      verificationSource: "forged-owner-check",
      evidenceNote: "The owner must not verify their own credential.",
    }).expect(403);

    const expiredCredential = await ownerPost(owner, "/api/owner/credentials", {
      title: "Expired certificate",
      issuer: "Example Academy",
      verificationUrl: "https://issuer.example/verify/expired",
      expiresAt: "2000-01-01T00:00:00Z",
    }).expect(201);
    expect(expiredCredential.body.data.verificationStatus).toBe("expired");

    await ownerPatch(owner, `/api/owner/credentials/${expiredCredential.body.data.id}`, {
      evidenceNote: "Revoked by the owner.",
    }).expect(200);
    await request(app)
      .get(`/api/public/credentials/${expiredCredential.body.data.publicId}`)
      .expect(200)
      .then((response) => expect(response.body.data.verificationStatus).toBe("expired"));
    await request(app)
      .delete(`/api/owner/credentials/${expiredCredential.body.data.id}`)
      .set("Cookie", owner.cookie)
      .set("x-csrf-token", owner.csrf)
      .expect(200);
    await request(app)
      .get(`/api/public/credentials/${expiredCredential.body.data.publicId}`)
      .expect(200)
      .then((response) => expect(response.body.data.verificationStatus).toBe("revoked"));
  });

  it("lets DELETE revoke credentials and tenant-scopes both resource models", async () => {
    const owner = await createSession();
    const credential = await ownerPost(owner, "/api/owner/credentials", {
      title: "Revocable credential",
      issuer: "Example Academy",
    }).expect(201);
    await request(app)
      .delete(`/api/owner/credentials/${credential.body.data.id}`)
      .set("Cookie", owner.cookie)
      .set("x-csrf-token", owner.csrf)
      .expect(200);
    const publicView = await request(app)
      .get(`/api/public/credentials/${credential.body.data.publicId}`)
      .expect(200);
    expect(publicView.body.data.verificationStatus).toBe("revoked");
    await ownerGet(owner, "/api/owner/credentials").expect(200);
    await ownerGet(owner, `/api/owner/credentials/${credential.body.data.id}`).expect(200);
    const otherOwner = await createSession();
    await ownerGet(otherOwner, `/api/owner/credentials/${credential.body.data.id}`).expect(404);
    await ownerPatch(otherOwner, `/api/owner/credentials/${credential.body.data.id}`, {
      title: "Cross-tenant modification",
    }).expect(404);

    await assertTenantIsolation(tenantModelIsolationResource({
      model: PassportModel,
      build: (value) => ({
        publicId: Buffer.from(value, "utf8").toString("hex").padEnd(24, "0"),
        visibility: "private" as const,
        issuedAt: new Date(),
      }),
      getValue: (document) => Buffer.from(document.publicId, "hex").toString("utf8").replace(/\0+$/g, ""),
      update: (value) => ({ publicId: Buffer.from(value, "utf8").toString("hex").padEnd(24, "0") }),
    }));
    await assertTenantIsolation(tenantModelIsolationResource({
      model: CredentialModel,
      build: (value) => ({
        publicId: randomUUID().replace(/-/g, "").padEnd(24, "x"),
        title: value,
        issuer: "Tenant isolation fixture",
      }),
      getValue: (document) => document.title,
      update: (value) => ({ title: value }),
    }));
  });
});
