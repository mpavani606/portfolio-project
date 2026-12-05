import { randomUUID } from "node:crypto";
import mongoose, { Types } from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { env } from "../config/env.js";
import app from "../app.js";
import {
  CodingProfileModel,
  ContributionRecordModel,
  IntegrationSyncModel,
} from "../models/coding-profiles.js";
import { ProfileModel } from "../models/portfolio.js";
import { SessionModel } from "../models/session.js";
import { TenantModel } from "../models/tenant.js";
import { UserModel } from "../models/user.js";
import { syncProviderProfile } from "../modules/integrations/provider-sync.service.js";
import { createCsrfToken, createOpaqueToken, hashToken } from "../utils/tokens.js";
import { assertTenantIsolation } from "./helpers/assert-tenant-isolation.js";
import { tenantModelIsolationResource } from "./helpers/tenant-model-isolation.js";

interface OwnerSession {
  cookie: string;
  csrf: string;
  slug: string;
  tenantId: Types.ObjectId;
}

async function createOwnerSession(): Promise<OwnerSession> {
  const suffix = randomUUID().replace(/-/g, "").slice(0, 16);
  const user = await UserModel.create({
    email: `coding-${suffix}@example.test`,
    passwordHash: "test-only-hash",
    isVerified: true,
  });
  const tenant = await TenantModel.create({
    ownerId: user._id,
    slug: `coding-${suffix}`,
    displayName: `Coding ${suffix}`,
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
    cookie: `qm_session=${token}; qm_csrf=${csrf}`,
    csrf,
    slug: tenant.slug,
    tenantId: tenant._id,
  };
}

function ownerPost(owner: OwnerSession, path: string, body: object) {
  return request(app)
    .post(path)
    .set("Cookie", owner.cookie)
    .set("x-csrf-token", owner.csrf)
    .send(body);
}

function ownerGet(owner: OwnerSession, path: string) {
  return request(app).get(path).set("Cookie", owner.cookie);
}

function ownerPatch(owner: OwnerSession, path: string, body: object) {
  return request(app)
    .patch(path)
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

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

beforeAll(async () => {
  await mongoose.connect(env.MONGODB_URI, { dbName: `qm-portfolio-coding-test-${process.pid}-${randomUUID().replace(/-/g, "")}` });
  await Promise.all([
    UserModel.init(),
    TenantModel.init(),
    SessionModel.init(),
    ProfileModel.init(),
    CodingProfileModel.init(),
    ContributionRecordModel.init(),
    IntegrationSyncModel.init(),
  ]);
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await Promise.all([
    SessionModel.deleteMany({}),
    TenantModel.deleteMany({}),
    UserModel.deleteMany({}),
    ProfileModel.deleteMany({}),
    CodingProfileModel.deleteMany({}),
    ContributionRecordModel.deleteMany({}),
    IntegrationSyncModel.deleteMany({}),
  ]);
});

afterAll(async () => {
  await mongoose.disconnect();
});

describe("coding profiles and integrations", () => {
  it("rejects manual stats for API-backed providers and returns a conflict for duplicate profiles", async () => {
    const owner = await createOwnerSession();
    await ownerGet(owner, "/api/owner/coding-profiles").expect(200);
    await request(app).get("/api/owner/coding-profiles").expect(401);

    await ownerPost(owner, "/api/owner/coding-profiles", {
      provider: "github",
      username: "octocat",
      profileUrl: "https://github.com/octocat",
      publicStats: { followers: 42 },
    }).expect(400);

    await ownerPost(owner, "/api/owner/coding-profiles", {
      provider: "other",
      username: "developer",
      profileUrl: "https://example.test/developer",
    }).expect(201);
    await ownerPost(owner, "/api/owner/coding-profiles", {
      provider: "other",
      username: "another-developer",
      profileUrl: "https://example.test/another-developer",
    }).expect(409);

    const github = await ownerPost(owner, "/api/owner/coding-profiles", {
      provider: "github",
      username: "octocat",
      profileUrl: "https://github.com/octocat",
    }).expect(201);
    await ownerPatch(owner, `/api/owner/coding-profiles/${github.body.data.id}`, {
      publicStats: { followers: 42 },
    }).expect(400);
  });

  it("syncs GitHub through official endpoints and returns only whitelisted cached data", async () => {
    const owner = await createOwnerSession();
    await ProfileModel.create({
      tenantId: owner.tenantId,
      fullName: "Owner",
      socialLinks: [],
      publicFields: { email: false, location: false },
      defaultLocale: "en",
      publishState: "published",
    });
    const secret = "NEVER_EXPOSE_SECRET";
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = input.toString();
      expect(new Headers(init?.headers).has("authorization")).toBe(false);
      if (url.endsWith("/users/octocat")) {
        return jsonResponse({
          login: "octocat",
          public_repos: 2,
          followers: 5,
          following: 3,
          secret,
        }, 200, { etag: '"user-v1"' });
      }
      if (url.includes("/repos?")) {
        return jsonResponse([{
          name: "hello-world",
          html_url: "https://github.com/octocat/hello-world",
          description: "Hello",
          language: "TypeScript",
          stargazers_count: 7,
          private: false,
          secret,
        }, {
          name: "private-repo",
          html_url: "https://github.com/octocat/private-repo",
          description: "Private",
          language: "Java",
          stargazers_count: 100,
          private: true,
        }], 200, { etag: '"repos-v1"', "x-ratelimit-remaining": "42" });
      }
      if (url.includes("/events/public?")) {
        return jsonResponse([{
          id: "event-1",
          type: "PullRequestEvent",
          repo: { name: "octocat/hello-world" },
          created_at: "2026-01-02T03:04:05Z",
          payload: {
            action: "opened",
            pull_request: {
              title: "Add hello",
              html_url: "https://github.com/octocat/hello-world/pull/1",
              merged: false,
              secret,
            },
          },
        }], 200, { etag: '"events-v1"' });
      }
      throw new Error(`Unexpected provider URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const sync = await ownerPost(owner, "/api/owner/integrations/github/sync", {
      username: "octocat",
    }).expect(200);
    expect(sync.body.data.stats).toMatchObject({
      repositoryCount: 2,
      publicRepositoryCount: 2,
      followers: 5,
      languages: [{ name: "TypeScript", repositoryCount: 1 }],
      latestRepositories: [{ name: "hello-world" }],
    });
    expect(sync.body.data.contributionGraph).toEqual({ status: "not_configured" });
    expect(JSON.stringify(sync.body)).not.toContain(secret);
    expect(JSON.stringify(sync.body)).not.toContain("private-repo");
    expect(JSON.stringify(sync.body)).not.toContain("Authorization");
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await ownerPost(owner, "/api/owner/integrations/github/sync", {
      username: "octocat",
    }).expect(429);

    const publicResponse = await request(app).get(`/api/public/${owner.slug}/github`).expect(200);
    expect(publicResponse.body.data).toMatchObject({
      provider: "github",
      username: "octocat",
      statsSource: "api",
      syncStatus: "ok",
      stale: false,
      contributionGraph: { status: "not_configured" },
    });
    expect(JSON.stringify(publicResponse.body)).not.toContain(secret);
    const publicContributions = await request(app)
      .get(`/api/public/${owner.slug}/contributions`)
      .expect(200);
    expect(publicContributions.body.data).toHaveLength(1);
    expect(publicContributions.body.data[0]).toMatchObject({
      contributionType: "pr",
      sourceVerified: true,
      sourceAttribution: "GitHub public REST API",
    });
    expect(JSON.stringify(publicContributions.body)).not.toContain(secret);

    fetchMock.mockImplementation(async () => new Response(null, { status: 304 }));
    const conditionalSync = await syncProviderProfile(owner.tenantId, "github", "octocat");
    expect(conditionalSync.stats).toMatchObject({ repositoryCount: 2 });
    expect(fetchMock.mock.calls.slice(3).every(([input, init]) => {
      const requestHeaders = new Headers(init?.headers);
      return input.toString().startsWith("https://api.github.com/")
        && requestHeaders.has("if-none-match");
    })).toBe(true);
  });

  it("returns stale cached data on provider rate limits and safe errors without cache", async () => {
    const owner = await createOwnerSession();
    await CodingProfileModel.create({
      tenantId: owner.tenantId,
      provider: "github",
      username: "octocat",
      profileUrl: "https://github.com/octocat",
      publicStats: { repositoryCount: 1 },
      statsSource: "api",
      syncStatus: "ok",
      visibility: "public",
    });

    await IntegrationSyncModel.create({
      tenantId: owner.tenantId,
      provider: "github",
      status: "ok",
      nextSyncAt: new Date(Date.now() + 60_000),
      cacheExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
      cachedPayload: {
        username: "octocat",
        stats: { repositoryCount: 1 },
        _user: { public_repos: 1 },
        _repositories: [],
        _events: [],
      },
    });
    let responseCount = 0;
    vi.stubGlobal("fetch", vi.fn(async () => {
      responseCount += 1;
      if (responseCount === 2) {
        return jsonResponse({ message: "provider detail" }, 404);
      }
      return jsonResponse({ message: "provider detail" }, 429);
    }));

    const stale = await syncProviderProfile(owner.tenantId, "github", "octocat");
    expect(stale).toMatchObject({
      stale: true,
      stats: { repositoryCount: 1 },
      safeErrorCode: "rate_limited",
    });
    const persisted = await IntegrationSyncModel.findOne({ tenantId: owner.tenantId, provider: "github" });
    expect(persisted?.status).toBe("stale");
    expect(JSON.stringify(persisted?.cachedPayload)).not.toContain("provider detail");

    const noCache = await syncProviderProfile(owner.tenantId, "github", "missing-user");
    expect(noCache).toMatchObject({ stale: false, safeErrorCode: "username_not_found" });
    const retained = await IntegrationSyncModel.findOne({ tenantId: owner.tenantId, provider: "github" });
    expect(retained?.cachedPayload).toMatchObject({
      username: "octocat",
      stats: { repositoryCount: 1 },
    });
    const limitedWithoutCache = await syncProviderProfile(owner.tenantId, "github", "another-user");
    expect(limitedWithoutCache).toMatchObject({ stale: false, safeErrorCode: "rate_limited" });
    expect(JSON.stringify(noCache)).not.toContain("provider detail");

    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ message: "provider detail" }, 404)));
    const badUsernameWithCache = await syncProviderProfile(owner.tenantId, "github", "octocat");
    expect(badUsernameWithCache).toMatchObject({
      stale: true,
      stats: { repositoryCount: 1 },
      safeErrorCode: "username_not_found",
    });
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new Error("untrusted upstream detail");
    }));
    const outage = await syncProviderProfile(owner.tenantId, "github", "octocat");
    expect(outage).toMatchObject({
      stale: true,
      stats: { repositoryCount: 1 },
      safeErrorCode: "network_error",
    });
    expect(JSON.stringify(outage)).not.toContain("untrusted upstream detail");
  });

  it("uses a configured GitHub token only server-side for the public contribution graph", async () => {
    const owner = await createOwnerSession();
    await ProfileModel.create({
      tenantId: owner.tenantId,
      fullName: "Owner",
      socialLinks: [],
      publicFields: { email: false, location: false },
      defaultLocale: "en",
      publishState: "published",
    });
    const fakeToken = "server-only-test-token";
    const previousToken = env.GITHUB_TOKEN;
    env.GITHUB_TOKEN = fakeToken;
    let graphqlAuthorization: string | null = null;
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = input.toString();
      if (url === "https://api.github.com/graphql") {
        graphqlAuthorization = new Headers(init?.headers).get("authorization");
        return jsonResponse({
          data: {
            user: {
              contributionsCollection: {
                contributionCalendar: {
                  totalContributions: 8,
                  weeks: [{ contributionDays: [{ date: "2026-01-01", contributionCount: 8 }] }],
                },
              },
            },
          },
        });
      }
      if (url.endsWith("/users/octocat")) {
        return jsonResponse({ login: "octocat", public_repos: 0, followers: 0, following: 0 });
      }
      if (url.includes("/repos?") || url.includes("/events/public?")) {
        return jsonResponse([]);
      }
      throw new Error(`Unexpected provider URL: ${url}`);
    }));

    try {
      await syncProviderProfile(owner.tenantId, "github", "octocat");
      expect(graphqlAuthorization).toBe(`Bearer ${fakeToken}`);
      const publicResponse = await request(app).get(`/api/public/${owner.slug}/github`).expect(200);
      expect(publicResponse.body.data.contributionGraph).toMatchObject({
        status: "ready",
        totalContributions: 8,
      });
      expect(JSON.stringify(publicResponse.body)).not.toContain(fakeToken);
    } finally {
      env.GITHUB_TOKEN = previousToken;
    }
  });

  it("keeps manual-only provider stats explicitly unverified and ignores provenance input", async () => {
    const owner = await createOwnerSession();
    await ProfileModel.create({
      tenantId: owner.tenantId,
      fullName: "Owner",
      socialLinks: [],
      publicFields: { email: false, location: false },
      defaultLocale: "en",
      publishState: "published",
    });
    const profile = await ownerPost(owner, "/api/owner/coding-profiles", {
      provider: "leetcode",
      username: "learner",
      profileUrl: "https://leetcode.com/u/learner/",
      publicStats: { rating: 1700, rank: "Guardian" },
      visibility: "public",
    }).expect(201);
    expect(profile.body.data).toMatchObject({
      statsSource: "manual",
      syncStatus: "disabled",
    });

    const contribution = await ownerPost(owner, "/api/owner/contributions", {
      provider: "github",
      repository: "owner/repo",
      contributionType: "pr",
      title: "Owner-entered contribution",
      url: "https://github.com/owner/repo/pull/1",
      occurredAt: "2026-01-01T00:00:00Z",
      visibility: "public",
      sourceVerified: true,
      sourceAttribution: "forged",
    }).expect(201);
    expect(contribution.body.data).toMatchObject({
      sourceVerified: false,
      sourceAttribution: "owner_entered",
    });
    await ownerPost(owner, "/api/owner/contributions", {
      provider: "github",
      repository: "owner/private-repo",
      contributionType: "issue",
      title: "Hidden contribution",
      url: "https://github.com/owner/private-repo/issues/2",
      occurredAt: "2026-01-02T00:00:00Z",
      visibility: "private",
    }).expect(201);
    const publicResponse = await request(app).get(`/api/public/${owner.slug}/coding-profiles`).expect(200);
    expect(publicResponse.body.data[0]).toMatchObject({
      provider: "leetcode",
      statsSource: "manual",
      statsLabel: "Manually entered, not verified",
    });
    const publicContributions = await request(app)
      .get(`/api/public/${owner.slug}/contributions`)
      .expect(200);
    expect(publicContributions.body.data).toHaveLength(1);
    expect(publicContributions.body.data[0].sourceVerified).toBe(false);
    expect(JSON.stringify(publicContributions.body)).not.toContain("Hidden contribution");
  });

  it("enforces tenant isolation for coding profiles and contribution records", async () => {
    await assertTenantIsolation(tenantModelIsolationResource({
      model: CodingProfileModel,
      build: (value) => ({
        provider: "other" as const,
        username: value,
        profileUrl: "https://example.test/profile",
        publicStats: {},
        statsSource: "manual" as const,
        syncStatus: "disabled" as const,
        visibility: "private" as const,
      }),
      getValue: (document) => document.username,
      update: (value) => ({ username: value }),
    }));
    await assertTenantIsolation(tenantModelIsolationResource({
      model: ContributionRecordModel,
      build: (value) => ({
        provider: "other" as const,
        repository: "example/repo",
        contributionType: "other" as const,
        title: value,
        url: "https://example.test/contribution",
        occurredAt: new Date("2026-01-01T00:00:00Z"),
        sourceAttribution: "owner_entered",
        sourceVerified: false,
        visibility: "private" as const,
      }),
      getValue: (document) => document.title,
      update: (value) => ({ title: value }),
    }));

    const ownerA = await createOwnerSession();
    const ownerB = await createOwnerSession();
    const profile = await ownerPost(ownerA, "/api/owner/coding-profiles", {
      provider: "other",
      username: "private-profile",
      profileUrl: "https://example.test/private-profile",
    }).expect(201);
    const contribution = await ownerPost(ownerA, "/api/owner/contributions", {
      provider: "other",
      repository: "private/repo",
      contributionType: "other",
      title: "Private record",
      url: "https://example.test/private-record",
      occurredAt: "2026-01-01T00:00:00Z",
    }).expect(201);
    await ownerGet(ownerB, `/api/owner/coding-profiles/${profile.body.data.id}`).expect(404);
    await ownerPatch(ownerB, `/api/owner/coding-profiles/${profile.body.data.id}`, {
      username: "stolen",
    }).expect(404);
    await ownerDelete(ownerB, `/api/owner/coding-profiles/${profile.body.data.id}`).expect(404);
    await ownerGet(ownerB, `/api/owner/contributions/${contribution.body.data.id}`).expect(404);
    await ownerPatch(ownerB, `/api/owner/contributions/${contribution.body.data.id}`, {
      title: "stolen",
    }).expect(404);
    await ownerDelete(ownerB, `/api/owner/contributions/${contribution.body.data.id}`).expect(404);
  });

  it("uses only the official GitLab and Codeforces APIs", async () => {
    const owner = await createOwnerSession();
    await CodingProfileModel.create([
      {
        tenantId: owner.tenantId,
        provider: "gitlab",
        username: "gitlab-user",
        profileUrl: "https://gitlab.com/gitlab-user",
        publicStats: {},
        statsSource: "api",
        syncStatus: "disabled",
        visibility: "public",
      },
      {
        tenantId: owner.tenantId,
        provider: "codeforces",
        username: "cf-user",
        profileUrl: "https://codeforces.com/profile/cf-user",
        publicStats: {},
        statsSource: "api",
        syncStatus: "disabled",
        visibility: "public",
      },
    ]);
    const urls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
      const url = input.toString();
      urls.push(url);
      if (url.startsWith("https://gitlab.com/api/v4/users?")) {
        return jsonResponse([{ id: 5, username: "gitlab-user", followers: 2 }]);
      }
      if (url.startsWith("https://gitlab.com/api/v4/users/5/projects")) {
        return jsonResponse([{
          name: "sample",
          web_url: "https://gitlab.com/gitlab-user/sample",
          language: "TypeScript",
          star_count: 3,
        }], 200, { "x-total": "1" });
      }
      if (url.startsWith("https://codeforces.com/api/user.info?")) {
        return jsonResponse({
          status: "OK",
          result: [{ rating: 1500, maxRating: 1800, rank: "specialist", contribution: 4 }],
        });
      }
      throw new Error(`Unexpected provider URL: ${url}`);
    }));

    const gitlab = await syncProviderProfile(owner.tenantId, "gitlab", "gitlab-user");
    const codeforces = await syncProviderProfile(owner.tenantId, "codeforces", "cf-user");
    expect(gitlab.stats).toMatchObject({
      publicRepositoryCount: 1,
      languages: [{ name: "TypeScript", repositoryCount: 1 }],
    });
    expect(codeforces.stats).toMatchObject({ rating: 1500, rank: "specialist" });
    expect(urls.every((url) =>
      url.startsWith("https://gitlab.com/api/v4/") || url.startsWith("https://codeforces.com/api/"),
    )).toBe(true);
  });
});
