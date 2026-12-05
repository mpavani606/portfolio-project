import { Router } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import {
  contentIdParamsSchema,
  guestbookCreateSchema,
  guestbookIdParamsSchema,
  publicArticleParamsSchema,
  type GuestbookCreate,
} from "../../../shared/content-cms.js";
import { publicSlugParamsSchema } from "../../../shared/portfolio.js";
import { getValidated, validate } from "../middleware/validate.js";
import { ArticleModel, GuestbookEntryModel, ResumeModel, TestimonialModel } from "../models/content-cms.js";
import { ProfileModel } from "../models/portfolio.js";
import { TenantModel } from "../models/tenant.js";
import { assetStorage } from "../modules/assets/storage.js";
import {
  consumeGuestbookChallenge,
  escapeHtml,
  hashIp,
  issueGuestbookChallenge,
  neutralizeArticleOutput,
  verifySignedResumeToken,
} from "../modules/content-cms.js";
import { ApiError } from "../utils/api-error.js";
import { fail, ok } from "../utils/response.js";

const router = Router();
const guestbookRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 3,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (request) => `${ipKeyGenerator(request.ip ?? "127.0.0.1")}:${request.params.slug ?? ""}`,
  handler: (_request, response) => fail(response, 429, { code: "RATE_LIMITED", message: "Too many guestbook submissions" }),
});

async function publishedTenant(slug: string) {
  const tenant = await TenantModel.findOne({ slug, status: "active" }).select("_id");
  if (!tenant) throw new ApiError(404, "NOT_FOUND", "Portfolio not found");
  if (!await ProfileModel.exists({ tenantId: tenant._id, publishState: "published" })) {
    throw new ApiError(404, "NOT_FOUND", "Portfolio not found");
  }
  return tenant._id;
}

router.get("/:slug/articles", validate(publicSlugParamsSchema, "params"), async (request, response) => {
  const { slug } = getValidated<{ slug: string }>(response, "params");
  const tenantId = await publishedTenant(slug);
  const tag = typeof request.query.tag === "string" ? request.query.tag : undefined;
  const page = Math.max(1, Number.parseInt(String(request.query.page ?? "1"), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(request.query.limit ?? "20"), 10) || 20));
  const filter: Record<string, unknown> = { tenantId, status: "published", publishedAt: { $lte: new Date() } };
  if (tag) filter.tags = tag;
  const [articles, total] = await Promise.all([
    ArticleModel.find(filter).sort({ publishedAt: -1 }).skip((page - 1) * limit).limit(limit),
    ArticleModel.countDocuments(filter),
  ]);
  ok(response, articles.map(neutralizeArticleOutput), { page, limit, total, pages: Math.ceil(total / limit) });
});

router.get("/:slug/articles/:articleSlug", validate(publicArticleParamsSchema, "params"), async (request, response) => {
  const { slug, articleSlug } = getValidated<{ slug: string; articleSlug: string }>(response, "params");
  const tenantId = await publishedTenant(slug);
  const article = await ArticleModel.findOne({
    tenantId, slug: articleSlug, status: "published", publishedAt: { $lte: new Date() },
  });
  if (!article) throw new ApiError(404, "NOT_FOUND", "Article not found");
  ok(response, neutralizeArticleOutput(article));
});

router.get("/:slug/resumes/:id/download", validate(publicSlugParamsSchema.extend({ id: contentIdParamsSchema.shape.id }), "params"), async (request, response) => {
  const { slug, id } = getValidated<{ slug: string; id: string }>(response, "params");
  const tenantId = await publishedTenant(slug);
  const resume = await ResumeModel.findOne({ _id: id, tenantId, visibility: "public" });
  if (!resume) throw new ApiError(404, "NOT_FOUND", "Resume not found");
  const body = await assetStorage.read(resume.storageKey);
  if (!body) throw new ApiError(404, "NOT_FOUND", "Resume file not found");
  response.setHeader("Content-Type", "application/pdf");
  response.setHeader("Content-Disposition", `inline; filename="${resume.originalName.replace(/["\r\n]/g, "_")}"`);
  response.send(body);
});

router.get("/resumes/file/:token", async (request, response) => {
  const token = request.params.token;
  const signed = verifySignedResumeToken(token);
  if (!signed) throw new ApiError(404, "NOT_FOUND", "Resume not found");
  const resume = await ResumeModel.findOne({ _id: signed.resumeId, tenantId: signed.tenantId });
  if (!resume) throw new ApiError(404, "NOT_FOUND", "Resume not found");
  const body = await assetStorage.read(resume.storageKey);
  if (!body) throw new ApiError(404, "NOT_FOUND", "Resume file not found");
  response.setHeader("Content-Type", "application/pdf");
  response.setHeader("Content-Disposition", `inline; filename="${resume.originalName.replace(/["\r\n]/g, "_")}"`);
  response.send(body);
});

router.get("/:slug/testimonials", validate(publicSlugParamsSchema, "params"), async (request, response) => {
  const { slug } = getValidated<{ slug: string }>(response, "params");
  const tenantId = await publishedTenant(slug);
  const items = await TestimonialModel.find({
    tenantId, permissionStatus: "granted", visibility: "public",
  }).sort({ date: -1, createdAt: -1 });
  ok(response, items.map((item) => ({
    id: item._id.toString(),
    authorName: escapeHtml(item.authorName),
    role: item.role ? escapeHtml(item.role) : null,
    company: item.company ? escapeHtml(item.company) : null,
    quote: escapeHtml(item.quote),
    date: item.date?.toISOString() ?? null,
  })));
});

router.get("/:slug/guestbook/challenge", validate(publicSlugParamsSchema, "params"), async (request, response) => {
  const { slug } = getValidated<{ slug: string }>(response, "params");
  await publishedTenant(slug);
  ok(response, { challenge: issueGuestbookChallenge(slug, request.ip ?? "unknown"), minimumFillTimeMs: 2_000 });
});

router.post("/:slug/guestbook", validate(publicSlugParamsSchema, "params"), guestbookRateLimit, validate(guestbookCreateSchema), async (request, response) => {
  const { slug } = getValidated<{ slug: string }>(response, "params");
  const input = getValidated<GuestbookCreate>(response, "body");
  const tenantId = await publishedTenant(slug);
  if (input.honeypot) {
    response.status(202);
    ok(response, { accepted: true });
    return;
  }
  if (!consumeGuestbookChallenge(input.challenge, slug, request.ip ?? "unknown")) {
    throw new ApiError(400, "VALIDATION_ERROR", "Guestbook form challenge is invalid or expired", {
      challenge: ["Load a fresh form and wait before submitting"],
    });
  }
  const linkCount = (input.message.match(/https?:\/\//gi) ?? []).length;
  if (linkCount > 2) throw new ApiError(400, "VALIDATION_ERROR", "Too many links in message", { message: ["Maximum 2 links"] });
  const ipHash = hashIp(request.ip ?? "unknown");
  const normalized = input.message.toLowerCase().replace(/\s+/g, " ").trim();
  const recent = await GuestbookEntryModel.find({ tenantId, ipHash })
    .sort({ createdAt: -1 })
    .limit(100)
    .select("message");
  if (recent.some((entry) => entry.message.toLowerCase().replace(/\s+/g, " ").trim() === normalized)) {
    throw new ApiError(409, "CONFLICT", "Duplicate guestbook message", { message: ["This message was already submitted"] });
  }
  await GuestbookEntryModel.create({
    tenantId, name: input.name, website: input.website || undefined,
    message: input.message, ipHash, moderationStatus: "pending",
  });
  response.status(202);
  ok(response, { accepted: true, moderationStatus: "pending" });
});

router.get("/:slug/guestbook", validate(publicSlugParamsSchema, "params"), async (request, response) => {
  const { slug } = getValidated<{ slug: string }>(response, "params");
  const tenantId = await publishedTenant(slug);
  const entries = await GuestbookEntryModel.find({ tenantId, moderationStatus: "approved" }).sort({ createdAt: -1 }).limit(100);
  ok(response, entries.map((entry) => ({
    id: entry._id.toString(),
    name: escapeHtml(entry.name),
    website: entry.website ? escapeHtml(entry.website) : null,
    message: escapeHtml(entry.message),
    createdAt: entry.createdAt,
  })));
});

router.post("/:slug/guestbook/:id/report", validate(publicSlugParamsSchema.extend(guestbookIdParamsSchema.shape), "params"), async (request, response) => {
  const { slug, id } = getValidated<{ slug: string; id: string }>(response, "params");
  const tenantId = await publishedTenant(slug);
  const entry = await GuestbookEntryModel.findOneAndUpdate(
    { _id: id, tenantId, moderationStatus: "approved" },
    { $inc: { reportCount: 1 } },
    { new: true },
  );
  if (!entry) throw new ApiError(404, "NOT_FOUND", "Guestbook entry not found");
  ok(response, { reported: true });
});

export default router;
