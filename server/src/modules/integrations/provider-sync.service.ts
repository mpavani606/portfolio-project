import { Types } from "mongoose";
import { env } from "../../config/env.js";
import {
  CodingProfileModel,
  ContributionRecordModel,
  IntegrationSyncModel,
  type CodingProvider,
} from "../../models/coding-profiles.js";

const CACHE_MS = 6 * 60 * 60 * 1000;
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 8_000;

interface ProviderCache {
  username?: string;
  stats?: Record<string, unknown>;
  _user?: unknown;
  _users?: unknown;
  _projects?: unknown;
  _repositories?: unknown;
  _events?: unknown;
  contributionGraph?: {
    status: "ready" | "not_configured" | "unavailable";
    totalContributions?: number;
    days?: Array<{ date: string; count: number }>;
  };
  etags?: Record<string, string>;
  rateLimit?: { remaining?: number; resetAt?: string; retryAfter?: string };
}

interface ProviderResult {
  data: unknown;
  etag?: string;
  headers: Headers;
  notModified: boolean;
}

class ProviderFailure extends Error {
  constructor(readonly safeCode: string) {
    super("External coding provider request failed");
    this.name = "ProviderFailure";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function numberValue(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function cachedPayload(value: unknown): ProviderCache {
  if (!isRecord(value)) {
    return {};
  }
  return value as ProviderCache;
}

function safeCodeFromResponse(response: Response): string {
  if (response.status === 404) {
    return "username_not_found";
  }
  if (response.status === 403 || response.status === 429) {
    return "rate_limited";
  }
  return "provider_unavailable";
}

async function requestJson(
  url: string,
  etag?: string,
  headers: Record<string, string> = {},
): Promise<ProviderResult> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "QM-Portfolio",
        ...(etag ? { "If-None-Match": etag } : {}),
        ...headers,
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new ProviderFailure("network_error");
  }
  if (response.status === 304) {
    return { data: null, etag, headers: response.headers, notModified: true };
  }
  if (!response.ok) {
    throw new ProviderFailure(safeCodeFromResponse(response));
  }
  let data: unknown;
  try {
    data = JSON.parse(await response.text()) as unknown;
  } catch {
    throw new ProviderFailure("invalid_provider_response");
  }
  return {
    data,
    etag: response.headers.get("etag") ?? undefined,
    headers: response.headers,
    notModified: false,
  };
}

async function requestGitHubGraph(
  username: string,
): Promise<NonNullable<ProviderCache["contributionGraph"]>> {
  if (!env.GITHUB_TOKEN) {
    return { status: "not_configured" };
  }
  let response: Response;
  try {
    response = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        "Content-Type": "application/json",
        "User-Agent": "QM-Portfolio",
      },
      body: JSON.stringify({
        query: `query($login: String!) {
          user(login: $login) {
            contributionsCollection {
              contributionCalendar {
                totalContributions
                weeks { contributionDays { date contributionCount } }
              }
            }
          }
        }`,
        variables: { login: username },
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return { status: "unavailable" };
  }
  if (!response.ok) {
    return { status: "unavailable" };
  }
  let data: unknown;
  try {
    data = JSON.parse(await response.text()) as unknown;
  } catch {
    return { status: "unavailable" };
  }
  const root = isRecord(data) ? data : {};
  const graphUser = isRecord(root.data) ? root.data.user : undefined;
  const collection = isRecord(graphUser) ? graphUser.contributionsCollection : undefined;
  const calendar = isRecord(collection) ? collection.contributionCalendar : undefined;
  if (!isRecord(calendar) || !Array.isArray(calendar.weeks)) {
    return { status: "unavailable" };
  }
  const days = calendar.weeks.flatMap((week) => {
    if (!isRecord(week) || !Array.isArray(week.contributionDays)) {
      return [];
    }
    return week.contributionDays.flatMap((day) => {
      if (!isRecord(day)) {
        return [];
      }
      const date = stringValue(day.date);
      const count = numberValue(day.contributionCount);
      return date && count !== undefined ? [{ date, count }] : [];
    });
  });
  return {
    status: "ready",
    totalContributions: numberValue(calendar.totalContributions) ?? 0,
    days,
  };
}

function rateLimit(headers: Headers): ProviderCache["rateLimit"] {
  const remaining = Number(headers.get("x-ratelimit-remaining"));
  const reset = Number(headers.get("x-ratelimit-reset"));
  return {
    ...(Number.isFinite(remaining) ? { remaining } : {}),
    ...(Number.isFinite(reset) && reset > 0
      ? { resetAt: new Date(reset * 1000).toISOString() }
      : {}),
    ...(headers.get("retry-after")
      ? { retryAfter: headers.get("retry-after") ?? undefined }
      : {}),
  };
}

function githubEventRecords(
  tenantId: Types.ObjectId,
  username: string,
  value: unknown,
): Array<Record<string, unknown>> {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((entry) => {
    if (!isRecord(entry) || !isRecord(entry.repo)) {
      return [];
    }
    const id = stringValue(entry.id);
    const eventType = stringValue(entry.type);
    const repo = stringValue(entry.repo.name);
    const occurredAt = stringValue(entry.created_at);
    const payload = isRecord(entry.payload) ? entry.payload : {};
    if (!id || !eventType || !repo || !occurredAt || Number.isNaN(new Date(occurredAt).getTime())) {
      return [];
    }

    let contributionType: "pr" | "issue" | "merged" | "review" | "release" | "other" = "other";
    let title = `${eventType} in ${repo}`;
    let url = `https://github.com/${repo}`;
    let role: string | undefined;
    if (eventType === "PullRequestEvent" || eventType === "PullRequestReviewEvent") {
      const pullRequest = isRecord(payload.pull_request) ? payload.pull_request : {};
      const merged = pullRequest.merged === true;
      contributionType = eventType === "PullRequestReviewEvent" ? "review" : merged ? "merged" : "pr";
      title = stringValue(pullRequest.title) ?? title;
      url = stringValue(pullRequest.html_url) ?? url;
      role = stringValue(payload.action);
    } else if (eventType === "IssuesEvent") {
      contributionType = "issue";
      const issue = isRecord(payload.issue) ? payload.issue : {};
      title = stringValue(issue.title) ?? title;
      url = stringValue(issue.html_url) ?? url;
      role = stringValue(payload.action);
    } else if (eventType === "ReleaseEvent") {
      contributionType = "release";
      const release = isRecord(payload.release) ? payload.release : {};
      title = stringValue(release.name) ?? stringValue(release.tag_name) ?? title;
      url = stringValue(release.html_url) ?? url;
    } else if (eventType === "PushEvent" && Array.isArray(payload.commits)) {
      const commit = payload.commits.find(isRecord);
      if (commit) {
        title = stringValue(commit.message)?.split("\n")[0] ?? title;
        const sha = stringValue(commit.sha);
        if (sha && /^[a-f\d]{7,64}$/i.test(sha)) {
          url = `https://github.com/${repo}/commit/${sha}`;
        }
      }
    }

    return [{
      tenantId,
      provider: "github",
      repository: repo,
      contributionType,
      title: title.slice(0, 300),
      url,
      role,
      occurredAt: new Date(occurredAt),
      sourceAttribution: "GitHub public REST API",
      sourceVerified: true,
      visibility: "public",
      externalId: `${username}:${id}`,
    }];
  });
}

async function upsertSync(
  tenantId: Types.ObjectId,
  provider: CodingProvider,
  fields: Record<string, unknown>,
) {
  return IntegrationSyncModel.findOneAndUpdate(
    { tenantId, provider },
    { $set: fields, $setOnInsert: { tenantId, provider } },
    { upsert: true, new: true, runValidators: true },
  );
}

async function syncGitHub(
  tenantId: Types.ObjectId,
  username: string,
): Promise<{ stale: boolean; data: ProviderCache; safeErrorCode?: string }> {
  const previousSync = await IntegrationSyncModel.findOne({ tenantId, provider: "github" });
  const previous = cachedPayload(previousSync?.cachedPayload);
  const previousMatchesUser = previous.username?.toLowerCase() === username.toLowerCase();
  const priorData = previousMatchesUser ? previous : {};
  const etags = { ...(priorData.etags ?? {}) };
  const apiHeaders: Record<string, string> = {};
  if (env.GITHUB_TOKEN) {
    apiHeaders.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
  }

  try {
    const userResult = await requestJson(
      `https://api.github.com/users/${encodeURIComponent(username)}`,
      etags.user,
      apiHeaders,
    );
    const user = userResult.notModified ? priorData._user : userResult.data;
    if (!isRecord(user)) {
      throw new ProviderFailure("invalid_provider_response");
    }
    if (userResult.etag) etags.user = userResult.etag;

    const repoResult = await requestJson(
      `https://api.github.com/users/${encodeURIComponent(username)}/repos?per_page=100&sort=updated`,
      etags.repositories,
      apiHeaders,
    );
    const repositories = repoResult.notModified ? priorData._repositories : repoResult.data;
    if (!Array.isArray(repositories)) {
      throw new ProviderFailure("invalid_provider_response");
    }
    if (repoResult.etag) etags.repositories = repoResult.etag;

    const eventResult = await requestJson(
      `https://api.github.com/users/${encodeURIComponent(username)}/events/public?per_page=100`,
      etags.events,
      apiHeaders,
    );
    const events = eventResult.notModified ? priorData._events : eventResult.data;
    if (!Array.isArray(events)) {
      throw new ProviderFailure("invalid_provider_response");
    }
    if (eventResult.etag) etags.events = eventResult.etag;

    const publicRepositories = repositories.flatMap((item) => {
      if (!isRecord(item) || item.private !== false) {
        return [];
      }
      const name = stringValue(item.name);
      const htmlUrl = stringValue(item.html_url);
      if (!name || !htmlUrl) {
        return [];
      }
      return [{
        name,
        html_url: htmlUrl,
        description: stringValue(item.description) ?? null,
        language: stringValue(item.language) ?? null,
        stargazers_count: numberValue(item.stargazers_count) ?? 0,
        private: false,
      }];
    });
    const languageCounts = new Map<string, number>();
    const latestRepositories = publicRepositories.flatMap((item) => {
      if (!isRecord(item)) {
        return [];
      }
      const name = stringValue(item.name);
      const htmlUrl = stringValue(item.html_url);
      if (!name || !htmlUrl) {
        return [];
      }
      const language = stringValue(item.language);
      if (language) {
        languageCounts.set(language, (languageCounts.get(language) ?? 0) + 1);
      }
      return [{
        name,
        url: htmlUrl,
        description: stringValue(item.description) ?? null,
        primaryLanguage: language ?? null,
        stars: numberValue(item.stargazers_count) ?? 0,
      }];
    });
    const graph = await requestGitHubGraph(username);
    const stats: Record<string, unknown> = {
      repositoryCount: numberValue(user.public_repos) ?? 0,
      publicRepositoryCount: numberValue(user.public_repos) ?? 0,
      followers: numberValue(user.followers) ?? 0,
      following: numberValue(user.following) ?? 0,
      languages: [...languageCounts.entries()]
        .map(([name, repositoryCount]) => ({ name, repositoryCount }))
        .sort((a, b) => b.repositoryCount - a.repositoryCount)
        .slice(0, 30),
      latestRepositories: latestRepositories.slice(0, 6),
      ...(graph.status === "ready"
        ? { contributionCount: graph.totalContributions ?? 0 }
        : {}),
    };
    const nextSyncAt = new Date(Date.now() + CACHE_MS);
    const now = new Date();
    const payload: ProviderCache = {
      username,
      stats,
      contributionGraph: graph,
      etags,
      rateLimit: rateLimit(repoResult.headers),
      _user: {
        public_repos: numberValue(user.public_repos) ?? 0,
        followers: numberValue(user.followers) ?? 0,
        following: numberValue(user.following) ?? 0,
      },
      _repositories: publicRepositories,
      _events: events,
    };
    await upsertSync(tenantId, "github", {
      status: "ok",
      lastSyncedAt: now,
      nextSyncAt,
      safeErrorCode: undefined,
      cachedPayload: payload,
      cacheExpiresAt: new Date(Date.now() + RETENTION_MS),
    });
    await CodingProfileModel.updateOne(
      { tenantId, provider: "github" },
      {
        $set: {
          username,
          profileUrl: `https://github.com/${username}`,
          publicStats: stats,
          statsSource: "api",
          lastSyncedAt: now,
          syncStatus: "ok",
        },
        $setOnInsert: { tenantId, provider: "github", visibility: "public" },
      },
      { upsert: true, runValidators: true },
    );
    const records = githubEventRecords(tenantId, username, events);
    if (records.length > 0) {
      await ContributionRecordModel.bulkWrite(records.map((record) => ({
        updateOne: {
          filter: { tenantId, provider: "github", externalId: record.externalId },
          update: { $set: record },
          upsert: true,
        },
      })));
    }
    return { stale: false, data: payload };
  } catch (error) {
    const safeErrorCode = error instanceof ProviderFailure ? error.safeCode : "provider_unavailable";
    const hasStaleCache = Boolean(priorData.stats);
    await upsertSync(tenantId, "github", {
      status: hasStaleCache ? "stale" : "error",
      nextSyncAt: new Date(Date.now() + 60_000),
      safeErrorCode,
      ...(hasStaleCache ? {} : { cacheExpiresAt: new Date(Date.now() + RETENTION_MS) }),
    });
    await CodingProfileModel.updateOne(
      { tenantId, provider: "github" },
      { $set: { syncStatus: hasStaleCache ? "stale" : "error" } },
    );
    if (!hasStaleCache) {
      return { stale: false, data: {}, safeErrorCode };
    }
    return { stale: true, data: priorData, safeErrorCode };
  }
}

async function fetchGitLab(
  username: string,
  previous: ProviderCache,
): Promise<{
  stats: Record<string, unknown>;
  etags: Record<string, string>;
  rateLimit: ProviderCache["rateLimit"];
  _users: unknown;
  _projects: unknown;
}> {
  const etags = { ...(previous.etags ?? {}) };
  const userResult = await requestJson(
    `https://gitlab.com/api/v4/users?username=${encodeURIComponent(username)}`,
    etags.user,
  );
  const users = userResult.notModified ? previous._users : userResult.data;
  if (!Array.isArray(users) || !isRecord(users[0])) {
    throw new ProviderFailure("username_not_found");
  }
  if (userResult.etag) etags.user = userResult.etag;
  const user = users[0];
  const userId = numberValue(user.id);
  if (userId === undefined) {
    throw new ProviderFailure("invalid_provider_response");
  }
  const projectsResult = await requestJson(
    `https://gitlab.com/api/v4/users/${userId}/projects?per_page=100&order_by=last_activity_at&sort=desc`,
    etags.projects,
  );
  const projectsValue = projectsResult.notModified ? previous._projects : projectsResult.data;
  const projects = Array.isArray(projectsValue) ? projectsValue : [];
  if (projectsResult.etag) etags.projects = projectsResult.etag;
  const languages = new Map<string, number>();
  const latestRepositories = projects.flatMap((project) => {
    if (!isRecord(project)) {
      return [];
    }
    const name = stringValue(project.name);
    const url = stringValue(project.web_url);
    if (!name || !url) {
      return [];
    }
    const language = stringValue(project.language);
    if (language) {
      languages.set(language, (languages.get(language) ?? 0) + 1);
    }
    return [{
      name,
      url,
      description: stringValue(project.description) ?? null,
      primaryLanguage: language ?? null,
      stars: numberValue(project.star_count) ?? 0,
    }];
  });
  return {
    stats: {
      publicRepositoryCount: projectsResult.headers.get("x-total")
        ? Number(projectsResult.headers.get("x-total"))
        : projects.length,
      followers: numberValue(user.followers),
      languages: [...languages.entries()].map(([name, repositoryCount]) => ({ name, repositoryCount })),
      latestRepositories: latestRepositories.slice(0, 6),
    },
    etags,
    rateLimit: rateLimit(projectsResult.headers),
    _users: users,
    _projects: projects,
  };
}

async function fetchCodeforces(
  username: string,
  previous: ProviderCache,
): Promise<{
  stats: Record<string, unknown>;
  etags: Record<string, string>;
  rateLimit: ProviderCache["rateLimit"];
  _user: unknown;
}> {
  const etags = { ...(previous.etags ?? {}) };
  const result = await requestJson(
    `https://codeforces.com/api/user.info?handles=${encodeURIComponent(username)}`,
    etags.user,
  );
  const source = result.notModified ? previous._user : result.data;
  if (result.etag) etags.user = result.etag;
  if (result.notModified && previous.stats) {
    return {
      stats: previous.stats,
      etags,
      rateLimit: rateLimit(result.headers),
      _user: previous._user,
    };
  }
  if (!isRecord(source) || source.status !== "OK" || !Array.isArray(source.result)) {
    throw new ProviderFailure("username_not_found");
  }
  const user = source.result[0];
  if (!isRecord(user)) {
    throw new ProviderFailure("username_not_found");
  }
  return {
    stats: {
      rating: numberValue(user.rating),
      maxRating: numberValue(user.maxRating),
      rank: stringValue(user.rank),
      contributionCount: numberValue(user.contribution),
    },
    etags,
    rateLimit: rateLimit(result.headers),
    _user: source,
  };
}

async function syncOfficialProfile(
  tenantId: Types.ObjectId,
  provider: "gitlab" | "codeforces",
  username: string,
): Promise<{ stats: Record<string, unknown>; stale: boolean; safeErrorCode?: string }> {
  const sync = await IntegrationSyncModel.findOne({ tenantId, provider });
  const prior = cachedPayload(sync?.cachedPayload);
  if (
    sync?.nextSyncAt
    && sync.nextSyncAt > new Date()
    && prior.username?.toLowerCase() === username.toLowerCase()
  ) {
    return {
      stats: prior.stats ?? {},
      stale: sync.status === "stale" || (sync.status === "error" && Boolean(prior.stats)),
      safeErrorCode: sync.safeErrorCode,
    };
  }
  try {
    const fetched = provider === "gitlab"
      ? await fetchGitLab(username, prior)
      : await fetchCodeforces(username, prior);
    const stats = fetched.stats;
    const now = new Date();
    await upsertSync(tenantId, provider, {
      status: "ok",
      lastSyncedAt: now,
      nextSyncAt: new Date(Date.now() + CACHE_MS),
      safeErrorCode: undefined,
      cachedPayload: {
        username,
        stats,
        etags: fetched.etags,
        rateLimit: fetched.rateLimit,
        ...("_users" in fetched ? { _users: fetched._users, _projects: fetched._projects } : {}),
        ...("_user" in fetched ? { _user: fetched._user } : {}),
      },
      cacheExpiresAt: new Date(Date.now() + RETENTION_MS),
    });
    await CodingProfileModel.updateOne(
      { tenantId, provider },
      { $set: { publicStats: stats, statsSource: "api", lastSyncedAt: now, syncStatus: "ok" } },
    );
    return { stats, stale: false };
  } catch (error) {
    const safeErrorCode = error instanceof ProviderFailure ? error.safeCode : "provider_unavailable";
    const stale = Boolean(prior.stats && prior.username?.toLowerCase() === username.toLowerCase());
    await upsertSync(tenantId, provider, {
      status: stale ? "stale" : "error",
      nextSyncAt: new Date(Date.now() + 60_000),
      safeErrorCode,
      ...(stale ? {} : { cacheExpiresAt: new Date(Date.now() + RETENTION_MS) }),
    });
    await CodingProfileModel.updateOne({ tenantId, provider }, { $set: { syncStatus: stale ? "stale" : "error" } });
    return {
      stats: stale ? prior.stats ?? {} : {},
      stale,
      safeErrorCode,
    };
  }
}

export async function syncProviderProfile(
  tenantId: Types.ObjectId,
  provider: CodingProvider,
  username: string,
): Promise<{ stats: Record<string, unknown>; stale: boolean; safeErrorCode?: string }> {
  if (provider === "github") {
    const result = await syncGitHub(tenantId, username);
    return {
      stats: result.data.stats ?? {},
      stale: result.stale,
      safeErrorCode: result.safeErrorCode,
    };
  }
  if (provider === "gitlab" || provider === "codeforces") {
    return syncOfficialProfile(tenantId, provider, username);
  }
  return { stats: {}, stale: false, safeErrorCode: "manual_only" };
}

export async function cachedProviderData(tenantId: Types.ObjectId, provider: CodingProvider) {
  const sync = await IntegrationSyncModel.findOne({ tenantId, provider });
  const payload = cachedPayload(sync?.cachedPayload);
  return {
    data: payload,
    stale: sync?.status === "stale"
      || (sync?.status === "error" && Boolean(payload.stats))
      || Boolean(sync?.nextSyncAt && sync.nextSyncAt <= new Date()),
    shouldRefresh: !sync || !sync.nextSyncAt || sync.nextSyncAt <= new Date(),
    status: sync?.status ?? "disabled",
    lastSyncedAt: sync?.lastSyncedAt?.toISOString() ?? null,
    safeErrorCode: sync?.safeErrorCode ?? null,
  };
}
