import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { env } from "../config/env.js";
import { ArticleModel, type ArticleDocument } from "../models/content-cms.js";

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export function sanitizeMarkdownForOutput(markdown: string): string {
  // Keep the stored Markdown untouched, but force raw HTML to render as text.
  // Also neutralize active URL schemes in Markdown links and images.
  return markdown
    .replace(/\]\(\s*(?:["']\s*)?(?:javascript|vbscript|data)\s*:[^)]*\)/gi, "](#)")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

interface GuestbookChallenge {
  slug: string;
  ip: string;
  issuedAt: number;
  expiresAt: number;
}

const guestbookChallenges = new Map<string, GuestbookChallenge>();
const guestbookChallengeLifetimeMs = 10 * 60 * 1000;
const guestbookMinimumFillMs = 2_000;

export function issueGuestbookChallenge(slug: string, ip: string): string {
  const now = Date.now();
  for (const [key, challenge] of guestbookChallenges) {
    if (challenge.expiresAt <= now) guestbookChallenges.delete(key);
  }
  if (guestbookChallenges.size >= 10_000) {
    const oldest = guestbookChallenges.keys().next().value as string | undefined;
    if (oldest) guestbookChallenges.delete(oldest);
  }
  const token = randomBytes(24).toString("base64url");
  guestbookChallenges.set(token, { slug, ip, issuedAt: now, expiresAt: now + guestbookChallengeLifetimeMs });
  return token;
}

export function consumeGuestbookChallenge(token: string, slug: string, ip: string): boolean {
  const challenge = guestbookChallenges.get(token);
  guestbookChallenges.delete(token);
  if (!challenge || challenge.slug !== slug || challenge.ip !== ip) return false;
  const now = Date.now();
  return challenge.expiresAt > now && now - challenge.issuedAt >= guestbookMinimumFillMs;
}

export function calculateReadingTime(markdown: string): number {
  const words = markdown.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

export function hashIp(ip: string): string {
  return createHash("sha256").update(env.SESSION_SECRET).update("\0").update(ip).digest("hex");
}

export function createSignedResumeToken(tenantId: string, resumeId: string, expiresAt: Date): string {
  const payload = Buffer.from(JSON.stringify({ tenantId, resumeId, exp: expiresAt.toISOString() })).toString("base64url");
  const signature = createHmac("sha256", env.SESSION_SECRET).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function verifySignedResumeToken(token: string): { tenantId: string; resumeId: string } | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  const expected = createHmac("sha256", env.SESSION_SECRET).update(payload).digest("base64url");
  const signatureBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (signatureBuffer.length !== expectedBuffer.length || !timingSafeEqual(signatureBuffer, expectedBuffer)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { tenantId?: string; resumeId?: string; exp?: string };
    if (!data.tenantId || !data.resumeId || !data.exp || new Date(data.exp).getTime() <= Date.now()) return null;
    return { tenantId: data.tenantId, resumeId: data.resumeId };
  } catch {
    return null;
  }
}

export function neutralizeArticleOutput(article: ArticleDocument) {
  return {
    id: article._id.toString(),
    title: article.title,
    slug: article.slug,
    excerpt: sanitizeMarkdownForOutput(article.excerpt ?? ""),
    bodyMarkdown: sanitizeMarkdownForOutput(article.bodyMarkdown),
    tags: article.tags,
    status: article.status,
    scheduledAt: article.scheduledAt?.toISOString() ?? null,
    publishedAt: article.publishedAt?.toISOString() ?? null,
    readingTimeMinutes: article.readingTimeMinutes,
    seo: {
      title: article.seo?.title ? escapeHtml(article.seo.title) : null,
      description: article.seo?.description ? escapeHtml(article.seo.description) : null,
      ogImage: article.seo?.ogImage ?? null,
    },
  };
}

export async function publishDueArticles(): Promise<number> {
  const now = new Date();
  const result = await ArticleModel.updateMany(
    { status: "scheduled", scheduledAt: { $lte: now } },
    { $set: { status: "published", publishedAt: now } },
  );
  return result.modifiedCount;
}
