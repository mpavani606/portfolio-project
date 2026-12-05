import { createHash } from "node:crypto";
import { Router } from "express";
import mongoose from "mongoose";
import {
  articleInputSchema,
  articleStatusSchema,
  articleUpdateSchema,
  contentIdParamsSchema,
  contentListQuerySchema,
  guestbookBulkSchema,
  guestbookModerationSchema,
  resumeInputSchema,
  resumeUpdateSchema,
  resumeVisibilitySchema,
  testimonialInputSchema,
  testimonialUpdateSchema,
  type ArticleInput,
  type ArticleUpdate,
  type ResumeInput,
  type ResumeUpdate,
  type TestimonialInput,
  type TestimonialUpdate,
} from "../../../shared/content-cms.js";
import { acceptPdfUpload } from "../middleware/pdf-upload.js";
import { getValidated, validate } from "../middleware/validate.js";
import {
  ArticleModel,
  GuestbookEntryModel,
  ResumeModel,
  TestimonialModel,
  type ResumeDocument,
} from "../models/content-cms.js";
import { AssetModel } from "../models/portfolio.js";
import { assetStorage } from "../modules/assets/storage.js";
import {
  calculateReadingTime,
  createSignedResumeToken,
  escapeHtml,
} from "../modules/content-cms.js";
import { ApiError } from "../utils/api-error.js";
import { getTenantId } from "../utils/request-context.js";
import { ok } from "../utils/response.js";

const router = Router();
const objectIdParams = contentIdParamsSchema;

function duplicateConflict(error: unknown, field: string): never {
  if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
    throw new ApiError(409, "CONFLICT", "A resource with that unique value already exists", {
      [field]: ["This value is already in use"],
    });
  }
  throw error;
}

router.get("/resumes", async (request, response) => {
  const tenantId = getTenantId(request);
  const resumes = await ResumeModel.find({ tenantId }).sort({ isActive: -1, createdAt: -1 });
  ok(response, resumes.map((resume) => ({
    id: resume._id.toString(), label: resume.label, type: resume.type, originalName: resume.originalName,
    sizeBytes: resume.sizeBytes, mime: resume.mime, sha256: resume.sha256, version: resume.version,
    isActive: resume.isActive, visibility: resume.visibility, createdAt: resume.createdAt,
  })));
});

router.post("/resumes", acceptPdfUpload, validate(resumeInputSchema), async (request, response) => {
  const tenantId = getTenantId(request);
  const input = getValidated<ResumeInput>(response, "body");
  const file = request.file;
  if (!file) throw new ApiError(400, "VALIDATION_ERROR", "A resume PDF is required", { resume: ["Resume file is required"] });
  if (file.originalname.slice(file.originalname.lastIndexOf(".")).toLowerCase() !== ".pdf") {
    throw new ApiError(400, "VALIDATION_ERROR", "Resume extension must be PDF", { resume: ["Invalid PDF extension"] });
  }
  if (file.buffer.length < 5 || file.buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
    throw new ApiError(400, "VALIDATION_ERROR", "File signature must be a PDF", { resume: ["Invalid PDF signature"] });
  }
  const stored = await assetStorage.putFile(tenantId.toString(), file.buffer, "pdf", "application/pdf");
  const session = await mongoose.startSession();
  const transactionResult: { resume: ResumeDocument | null } = { resume: null };
  try {
    await session.withTransaction(async () => {
      const latest = await ResumeModel.findOne({ tenantId }).sort({ version: -1 }).select("version").session(session);
      transactionResult.resume = new ResumeModel({
        tenantId, ...input, storageKey: stored.key, originalName: file.originalname,
        sizeBytes: file.size, mime: "application/pdf",
        sha256: createHash("sha256").update(file.buffer).digest("hex"),
        version: (latest?.version ?? 0) + 1, isActive: latest === null,
      });
      await transactionResult.resume.save({ session });
    });
    const resume = transactionResult.resume;
    if (!resume) throw new Error("Resume transaction completed without a document");
    response.status(201);
    ok(response, {
      id: resume._id.toString(), label: resume.label, type: resume.type, originalName: resume.originalName,
      sizeBytes: resume.sizeBytes, sha256: resume.sha256, version: resume.version,
      isActive: resume.isActive, visibility: resume.visibility,
    });
  } catch (error) {
    await assetStorage.remove(stored.key);
    throw error;
  } finally {
    await session.endSession();
  }
});

router.get("/resumes/:id", validate(objectIdParams, "params"), async (request, response) => {
  const tenantId = getTenantId(request);
  const { id } = getValidated<{ id: string }>(response, "params");
  const resume = await ResumeModel.findOne({ _id: id, tenantId });
  if (!resume) throw new ApiError(404, "NOT_FOUND", "Resume not found");
  ok(response, { id: resume._id.toString(), label: resume.label, type: resume.type, originalName: resume.originalName, sizeBytes: resume.sizeBytes, sha256: resume.sha256, version: resume.version, isActive: resume.isActive, visibility: resume.visibility });
});

router.patch("/resumes/:id", validate(objectIdParams, "params"), validate(resumeUpdateSchema), async (request, response) => {
  const tenantId = getTenantId(request);
  const { id } = getValidated<{ id: string }>(response, "params");
  const input = getValidated<ResumeUpdate>(response, "body");
  const resume = await ResumeModel.findOneAndUpdate(
    { _id: id, tenantId }, { $set: input }, { new: true, runValidators: true },
  );
  if (!resume) throw new ApiError(404, "NOT_FOUND", "Resume not found");
  ok(response, { id: resume._id.toString(), label: resume.label, type: resume.type, visibility: resume.visibility });
});

router.patch("/resumes/:id/visibility", validate(objectIdParams, "params"), validate(resumeVisibilitySchema), async (request, response) => {
  const tenantId = getTenantId(request);
  const { id } = getValidated<{ id: string }>(response, "params");
  const { visibility } = getValidated<{ visibility: "public" | "private" }>(response, "body");
  const resume = await ResumeModel.findOneAndUpdate({ _id: id, tenantId }, { $set: { visibility } }, { new: true, runValidators: true });
  if (!resume) throw new ApiError(404, "NOT_FOUND", "Resume not found");
  ok(response, { id: resume._id.toString(), visibility: resume.visibility });
});

router.patch("/resumes/:id/active", validate(objectIdParams, "params"), async (request, response) => {
  const tenantId = getTenantId(request);
  const { id } = getValidated<{ id: string }>(response, "params");
  const session = await mongoose.startSession();
  let activeId: string | undefined;
  try {
    await session.withTransaction(async () => {
      const resume = await ResumeModel.findOne({ _id: id, tenantId }).session(session);
      if (!resume) throw new ApiError(404, "NOT_FOUND", "Resume not found");
      await ResumeModel.updateMany({ tenantId, isActive: true }, { $set: { isActive: false } }, { session });
      const active = await ResumeModel.findOneAndUpdate(
        { _id: id, tenantId },
        { $set: { isActive: true } },
        { new: true, runValidators: true, session },
      );
      if (!active) throw new ApiError(404, "NOT_FOUND", "Resume not found");
      activeId = active._id.toString();
    });
  } finally {
    await session.endSession();
  }
  ok(response, { id: activeId, isActive: true });
});

router.get("/resumes/:id/signed-url", validate(objectIdParams, "params"), async (request, response) => {
  const tenantId = getTenantId(request);
  const { id } = getValidated<{ id: string }>(response, "params");
  const resume = await ResumeModel.findOne({ _id: id, tenantId });
  if (!resume) throw new ApiError(404, "NOT_FOUND", "Resume not found");
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
  const token = createSignedResumeToken(tenantId.toString(), id, expiresAt);
  ok(response, { url: `/api/public/resumes/file/${encodeURIComponent(token)}`, expiresAt: expiresAt.toISOString() });
});

router.delete("/resumes/:id", validate(objectIdParams, "params"), async (request, response) => {
  const tenantId = getTenantId(request);
  const { id } = getValidated<{ id: string }>(response, "params");
  const resume = await ResumeModel.findOneAndDelete({ _id: id, tenantId });
  if (!resume) throw new ApiError(404, "NOT_FOUND", "Resume not found");
  await assetStorage.remove(resume.storageKey);
  ok(response, { deleted: true });
});

router.get("/articles", validate(contentListQuerySchema, "query"), async (request, response) => {
  const tenantId = getTenantId(request);
  const query = getValidated<{ page: number; limit: number; q?: string; status?: string }>(response, "query");
  const filter: Record<string, unknown> = { tenantId };
  if (query.status) filter.status = query.status;
  if (query.q) {
    const q = query.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [{ title: new RegExp(q, "i") }, { excerpt: new RegExp(q, "i") }];
  }
  const [articles, total] = await Promise.all([
    ArticleModel.find(filter).sort({ createdAt: -1 }).skip((query.page - 1) * query.limit).limit(query.limit),
    ArticleModel.countDocuments(filter),
  ]);
  ok(response, articles.map((article) => ({
    id: article._id.toString(), title: article.title, slug: article.slug, status: article.status,
    scheduledAt: article.scheduledAt?.toISOString() ?? null, publishedAt: article.publishedAt?.toISOString() ?? null,
    readingTimeMinutes: article.readingTimeMinutes,
  })), { page: query.page, limit: query.limit, total, pages: Math.ceil(total / query.limit) });
});

router.get("/articles/:id", validate(objectIdParams, "params"), async (request, response) => {
  const tenantId = getTenantId(request);
  const { id } = getValidated<{ id: string }>(response, "params");
  const article = await ArticleModel.findOne({ _id: id, tenantId });
  if (!article) throw new ApiError(404, "NOT_FOUND", "Article not found");
  ok(response, {
    id: article._id.toString(), title: article.title, slug: article.slug, excerpt: article.excerpt ?? null,
    bodyMarkdown: article.bodyMarkdown, tags: article.tags, status: article.status,
    scheduledAt: article.scheduledAt?.toISOString() ?? null, publishedAt: article.publishedAt?.toISOString() ?? null,
    readingTimeMinutes: article.readingTimeMinutes, seo: article.seo, coverAsset: article.coverAsset?.toString() ?? null,
  });
});

router.post("/articles", validate(articleInputSchema), async (request, response) => {
  const tenantId = getTenantId(request);
  const input = getValidated<ArticleInput>(response, "body");
  if (input.coverAsset) {
    if (!await AssetModel.exists({ _id: input.coverAsset, tenantId })) throw new ApiError(404, "NOT_FOUND", "Cover asset not found");
  }
  try {
    const article = await ArticleModel.create({
      tenantId, ...input, coverAsset: input.coverAsset ?? null,
      readingTimeMinutes: calculateReadingTime(input.bodyMarkdown),
      publishedAt: input.status === "published" ? new Date() : undefined,
    });
    response.status(201);
    ok(response, {
      id: article._id.toString(), title: article.title, slug: article.slug, status: article.status,
      readingTimeMinutes: article.readingTimeMinutes, scheduledAt: article.scheduledAt?.toISOString() ?? null,
    });
  } catch (error) { duplicateConflict(error, "slug"); }
});

router.patch("/articles/:id", validate(objectIdParams, "params"), validate(articleUpdateSchema), async (request, response) => {
  const tenantId = getTenantId(request);
  const { id } = getValidated<{ id: string }>(response, "params");
  const input = getValidated<ArticleUpdate>(response, "body");
  if (input.coverAsset) {
    if (!await AssetModel.exists({ _id: input.coverAsset, tenantId })) throw new ApiError(404, "NOT_FOUND", "Cover asset not found");
  }
  const update: Record<string, unknown> = { ...input };
  if (input.bodyMarkdown) update.readingTimeMinutes = calculateReadingTime(input.bodyMarkdown);
  if (input.status === "published") update.publishedAt = new Date();
  if (input.status === "draft" || input.status === "archived") update.publishedAt = null;
  try {
    const article = await ArticleModel.findOneAndUpdate({ _id: id, tenantId }, { $set: update }, { new: true, runValidators: true });
    if (!article) throw new ApiError(404, "NOT_FOUND", "Article not found");
    ok(response, { id: article._id.toString(), title: article.title, slug: article.slug, status: article.status, readingTimeMinutes: article.readingTimeMinutes });
  } catch (error) { duplicateConflict(error, "slug"); }
});

router.delete("/articles/:id", validate(objectIdParams, "params"), async (request, response) => {
  const tenantId = getTenantId(request);
  const { id } = getValidated<{ id: string }>(response, "params");
  const result = await ArticleModel.deleteOne({ _id: id, tenantId });
  if (!result.deletedCount) throw new ApiError(404, "NOT_FOUND", "Article not found");
  ok(response, { deleted: true });
});

router.patch("/articles/:id/status", validate(objectIdParams, "params"), validate(articleStatusSchema), async (request, response) => {
  const tenantId = getTenantId(request);
  const { id } = getValidated<{ id: string }>(response, "params");
  const { status, scheduledAt } = getValidated<{ status: "draft" | "scheduled" | "published" | "archived"; scheduledAt?: Date }>(response, "body");
  const update: Record<string, unknown> = {
    status,
    publishedAt: status === "published" ? new Date() : null,
  };
  if (status === "scheduled") update.scheduledAt = scheduledAt;
  const article = await ArticleModel.findOneAndUpdate(
    { _id: id, tenantId },
    { $set: update },
    { new: true, runValidators: true },
  );
  if (!article) throw new ApiError(404, "NOT_FOUND", "Article not found");
  ok(response, { id: article._id.toString(), status: article.status, publishedAt: article.publishedAt?.toISOString() ?? null });
});

router.get("/testimonials", validate(contentListQuerySchema, "query"), async (request, response) => {
  const tenantId = getTenantId(request);
  const query = getValidated<{ page: number; limit: number; status?: string }>(response, "query");
  const filter: Record<string, unknown> = { tenantId };
  if (query.status) filter.permissionStatus = query.status;
  const [items, total] = await Promise.all([
    TestimonialModel.find(filter).sort({ date: -1, createdAt: -1 }).skip((query.page - 1) * query.limit).limit(query.limit),
    TestimonialModel.countDocuments(filter),
  ]);
  ok(response, items.map((item) => ({
    id: item._id.toString(), authorName: item.authorName, role: item.role ?? null, company: item.company ?? null,
    quote: item.quote, date: item.date?.toISOString() ?? null, permissionStatus: item.permissionStatus,
    permissionNote: item.permissionNote ?? null, evidenceUrl: item.evidenceUrl ?? null, visibility: item.visibility,
  })), { page: query.page, limit: query.limit, total, pages: Math.ceil(total / query.limit) });
});

router.get("/testimonials/:id", validate(objectIdParams, "params"), async (request, response) => {
  const tenantId = getTenantId(request);
  const { id } = getValidated<{ id: string }>(response, "params");
  const item = await TestimonialModel.findOne({ _id: id, tenantId });
  if (!item) throw new ApiError(404, "NOT_FOUND", "Testimonial not found");
  ok(response, {
    id: item._id.toString(), authorName: item.authorName, role: item.role ?? null,
    company: item.company ?? null, quote: item.quote, date: item.date?.toISOString() ?? null,
    permissionStatus: item.permissionStatus, permissionNote: item.permissionNote ?? null,
    evidenceUrl: item.evidenceUrl ?? null, visibility: item.visibility,
  });
});

router.post("/testimonials", validate(testimonialInputSchema), async (request, response) => {
  const tenantId = getTenantId(request);
  const input = getValidated<TestimonialInput>(response, "body");
  const item = await TestimonialModel.create({ tenantId, ...input });
  response.status(201);
  ok(response, { id: item._id.toString(), authorName: item.authorName, permissionStatus: item.permissionStatus, visibility: item.visibility });
});

router.patch("/testimonials/:id", validate(objectIdParams, "params"), validate(testimonialUpdateSchema), async (request, response) => {
  const tenantId = getTenantId(request);
  const { id } = getValidated<{ id: string }>(response, "params");
  const input = getValidated<TestimonialUpdate>(response, "body");
  const item = await TestimonialModel.findOneAndUpdate({ _id: id, tenantId }, { $set: input }, { new: true, runValidators: true });
  if (!item) throw new ApiError(404, "NOT_FOUND", "Testimonial not found");
  ok(response, { id: item._id.toString(), permissionStatus: item.permissionStatus, visibility: item.visibility });
});

router.delete("/testimonials/:id", validate(objectIdParams, "params"), async (request, response) => {
  const tenantId = getTenantId(request);
  const { id } = getValidated<{ id: string }>(response, "params");
  const result = await TestimonialModel.deleteOne({ _id: id, tenantId });
  if (!result.deletedCount) throw new ApiError(404, "NOT_FOUND", "Testimonial not found");
  ok(response, { deleted: true });
});

router.get("/guestbook", validate(contentListQuerySchema, "query"), async (request, response) => {
  const tenantId = getTenantId(request);
  const query = getValidated<{ page: number; limit: number; status?: string }>(response, "query");
  const filter: Record<string, unknown> = { tenantId };
  if (query.status) filter.moderationStatus = query.status;
  const [items, total] = await Promise.all([
    GuestbookEntryModel.find(filter).sort({ createdAt: -1 }).skip((query.page - 1) * query.limit).limit(query.limit),
    GuestbookEntryModel.countDocuments(filter),
  ]);
  ok(response, items.map((item) => ({
    id: item._id.toString(), name: escapeHtml(item.name), website: item.website ? escapeHtml(item.website) : null,
    message: escapeHtml(item.message), moderationStatus: item.moderationStatus,
    reportCount: item.reportCount, moderatedAt: item.moderatedAt?.toISOString() ?? null, createdAt: item.createdAt,
  })), { page: query.page, limit: query.limit, total, pages: Math.ceil(total / query.limit) });
});

router.patch("/guestbook/:id/moderation", validate(objectIdParams, "params"), validate(guestbookModerationSchema), async (request, response) => {
  const tenantId = getTenantId(request);
  const { id } = getValidated<{ id: string }>(response, "params");
  const { moderationStatus } = getValidated<{ moderationStatus: "approved" | "rejected" | "hidden" }>(response, "body");
  const item = await GuestbookEntryModel.findOneAndUpdate(
    { _id: id, tenantId },
    { $set: { moderationStatus, moderatedAt: new Date() } },
    { new: true, runValidators: true },
  );
  if (!item) throw new ApiError(404, "NOT_FOUND", "Guestbook entry not found");
  ok(response, { id: item._id.toString(), moderationStatus: item.moderationStatus });
});

router.post("/guestbook/bulk-moderation", validate(guestbookBulkSchema), async (request, response) => {
  const tenantId = getTenantId(request);
  const input = getValidated<{ ids: string[]; moderationStatus: "approved" | "rejected" | "hidden" }>(response, "body");
  const result = await GuestbookEntryModel.updateMany(
    { tenantId, _id: { $in: input.ids } },
    { $set: { moderationStatus: input.moderationStatus, moderatedAt: new Date() } },
  );
  ok(response, { matched: result.matchedCount, modified: result.modifiedCount });
});

export default router;
