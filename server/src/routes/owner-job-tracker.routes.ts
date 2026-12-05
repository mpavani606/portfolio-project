/* Mongoose uses a heterogeneous child-resource map below; route DTOs intentionally normalize those documents. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Router } from "express";
import { Types } from "mongoose";
import type { ZodType } from "zod";
import { jobCreateSchema, jobIdParamsSchema, jobQuerySchema, jobStatusSchema, jobUpdateSchema, interviewCreateSchema, offerCreateSchema, reminderCreateSchema, trackerExportQuerySchema, trackerPagingSchema, trackerRecordIdParamsSchema, trackerRecordUpdateSchema } from "../../../shared/job-tracker.js";
import { getValidated, validate } from "../middleware/validate.js";
import { ApplicationStatusEventModel, InterviewModel, JobApplicationModel, OfferModel, ReminderModel, type JobApplicationStatus } from "../models/job-tracker.js";
import { ApiError } from "../utils/api-error.js";
import { getTenantId } from "../utils/request-context.js";
import { ok } from "../utils/response.js";

const router = Router();
const transitions: Record<JobApplicationStatus, JobApplicationStatus[]> = { saved: ["preparing", "applied", "withdrawn"], preparing: ["applied", "withdrawn"], applied: ["screening", "interviewing", "assessment", "rejected", "withdrawn"], screening: ["interviewing", "assessment", "rejected", "withdrawn"], interviewing: ["assessment", "offer", "rejected", "withdrawn"], assessment: ["interviewing", "offer", "rejected", "withdrawn"], offer: ["rejected", "withdrawn"], rejected: [], withdrawn: [] };
const iso = (value?: Date) => value?.toISOString() ?? null;
const jobDto = (d: any) => ({ id: d._id.toString(), company: d.company, roleTitle: d.roleTitle, jobUrl: d.jobUrl ?? null, source: d.source, location: d.location ?? null, workMode: d.workMode ?? null, appliedAt: iso(d.appliedAt), status: d.status, priority: d.priority, contactName: d.contactName ?? null, contactEmail: d.contactEmail ?? null, followUpAt: iso(d.followUpAt), privateNotes: d.privateNotes ?? null, archivedAt: iso(d.archivedAt), createdAt: iso(d.createdAt), updatedAt: iso(d.updatedAt) });
const recordDto = (d: any) => { const v = d.toObject(); delete v.tenantId; delete v.__v; return { ...v, id: d._id.toString(), _id: undefined, applicationId: d.applicationId.toString(), createdAt: iso(d.createdAt), updatedAt: iso(d.updatedAt), scheduledAt: iso(d.scheduledAt), offerDate: iso(d.offerDate), deadline: iso(d.deadline), followUpAt: iso(d.followUpAt), remindAt: iso(d.remindAt) }; };
const getApp = async (tenantId: Types.ObjectId, id: string) => { const app = await JobApplicationModel.findOne({ _id: id, tenantId }); if (!app) throw new ApiError(404, "NOT_FOUND", "Job application not found"); return app; };
const escapeCsv = (value: unknown) => { let text = value == null ? "" : value instanceof Date ? value.toISOString() : String(value); if (/^[=+\-@]/.test(text)) text = `'${text}`; return `"${text.replace(/"/g, '""')}"`; };

router.get("/job-applications/export.csv", validate(trackerExportQuerySchema, "query"), async (req, res) => {
  const tenantId = getTenantId(req); const { includeNotes } = getValidated<{ includeNotes: "true" | "false" }>(res, "query");
  const rows = await JobApplicationModel.find({ tenantId }).sort({ createdAt: -1 }).limit(10000);
  const fields = ["company", "roleTitle", "jobUrl", "source", "location", "workMode", "appliedAt", "status", "priority", "contactName", "contactEmail", "followUpAt", ...(includeNotes === "true" ? ["privateNotes"] : [])];
  const lines = [fields.join(","), ...rows.map((row) => fields.map((field) => escapeCsv((row as any)[field])).join(","))];
  res.type("text/csv").set("Content-Disposition", "attachment; filename=job-applications.csv").send(lines.join("\r\n"));
});
router.get("/job-applications/summary", async (req, res) => {
  const tenantId = getTenantId(req); const active = { $nin: ["rejected", "withdrawn"] };
  const [total, activeCount, interviewsThisWeek, offers] = await Promise.all([
    JobApplicationModel.countDocuments({ tenantId, archivedAt: { $exists: false } }), JobApplicationModel.countDocuments({ tenantId, archivedAt: { $exists: false }, status: active }),
    InterviewModel.countDocuments({ tenantId, scheduledAt: { $gte: new Date(), $lt: new Date(Date.now() + 7 * 86400000) } }), JobApplicationModel.countDocuments({ tenantId, status: "offer", archivedAt: { $exists: false } }),
  ]); ok(res, { total, active: activeCount, interviewsThisWeek, offers });
});
router.get("/job-applications/upcoming", validate(trackerPagingSchema, "query"), async (req, res) => {
  const tenantId = getTenantId(req); const { page, limit } = getValidated<{ page: number; limit: number }>(res, "query"); const now = new Date();
  const [interviews, followUps] = await Promise.all([
    InterviewModel.find({ tenantId, scheduledAt: { $gte: now } }).sort({ scheduledAt: 1 }).skip((page - 1) * limit).limit(limit),
    JobApplicationModel.find({ tenantId, archivedAt: { $exists: false }, followUpAt: { $gte: now } }).sort({ followUpAt: 1 }).skip((page - 1) * limit).limit(limit),
  ]); ok(res, { interviews: interviews.map(recordDto), followUps: followUps.map(jobDto), page, limit });
});
router.get("/job-applications", validate(jobQuerySchema, "query"), async (req, res) => {
  const tenantId = getTenantId(req); const q = getValidated<ReturnType<typeof jobQuerySchema.parse>>(res, "query");
  const filter: Record<string, any> = { tenantId, archivedAt: q.archived === "true" ? { $exists: true } : { $exists: false } };
  if (q.status) filter.status = q.status; if (q.priority) filter.priority = q.priority; if (q.source) filter.source = q.source;
  if (q.q) filter.$or = ["company", "roleTitle", "location"].map((key) => ({ [key]: { $regex: q.q!.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } }));
  if (q.from || q.to) filter.appliedAt = { ...(q.from ? { $gte: new Date(q.from) } : {}), ...(q.to ? { $lte: new Date(q.to) } : {}) };
  const [items, total] = await Promise.all([JobApplicationModel.find(filter).sort({ updatedAt: -1 }).skip((q.page - 1) * q.limit).limit(q.limit), JobApplicationModel.countDocuments(filter)]);
  ok(res, { items: items.map(jobDto), total, page: q.page, limit: q.limit });
});
router.post("/job-applications", validate(jobCreateSchema), async (req, res) => {
  const tenantId = getTenantId(req); const input = getValidated<ReturnType<typeof jobCreateSchema.parse>>(res, "body");
  if (input.status === "applied" && !input.appliedAt) throw new ApiError(422, "VALIDATION_ERROR", "appliedAt is required when status is applied", { appliedAt: ["Required"] });
  const app = await JobApplicationModel.create({ ...input, tenantId, ...(input.appliedAt ? { appliedAt: new Date(input.appliedAt) } : {}) });
  if (app.status !== "saved") await ApplicationStatusEventModel.create({ tenantId, applicationId: app._id, from: "saved", to: app.status, at: new Date() });
  res.status(201); ok(res, jobDto(app));
});
router.get("/job-applications/:id/status-history", validate(jobIdParamsSchema, "params"), async (req, res) => { const tenantId = getTenantId(req); const { id } = getValidated<{ id: string }>(res, "params"); await getApp(tenantId, id); const events = await ApplicationStatusEventModel.find({ tenantId, applicationId: id }).sort({ at: 1 }); ok(res, events.map((e) => ({ id: e._id.toString(), from: e.from, to: e.to, at: iso(e.at) }))); });
router.patch("/job-applications/:id/status", validate(jobIdParamsSchema, "params"), validate(jobStatusSchema), async (req, res) => {
  const tenantId = getTenantId(req); const { id } = getValidated<{ id: string }>(res, "params"); const input = getValidated<ReturnType<typeof jobStatusSchema.parse>>(res, "body"); const app = await getApp(tenantId, id);
  if (app.status === "rejected" || app.status === "withdrawn") throw new ApiError(422, "VALIDATION_ERROR", `Reopen this application before changing its status. Allowed: saved (explicit reopen action)`);
  if (!transitions[app.status].includes(input.status)) throw new ApiError(422, "VALIDATION_ERROR", `Invalid transition from ${app.status}. Allowed: ${transitions[app.status].join(", ") || "none"}`);
  if (input.status === "applied" && !app.appliedAt && !input.appliedAt) throw new ApiError(422, "VALIDATION_ERROR", "appliedAt is required when moving to applied", { appliedAt: ["Required"] });
  const from = app.status; app.status = input.status; if (input.appliedAt) app.appliedAt = new Date(input.appliedAt); await app.save(); await ApplicationStatusEventModel.create({ tenantId, applicationId: app._id, from, to: app.status, at: new Date() }); ok(res, jobDto(app));
});
router.post("/job-applications/:id/reopen", validate(jobIdParamsSchema, "params"), async (req, res) => { const tenantId = getTenantId(req); const { id } = getValidated<{ id: string }>(res, "params"); const app = await getApp(tenantId, id); if (!["rejected", "withdrawn"].includes(app.status)) throw new ApiError(422, "VALIDATION_ERROR", "Only rejected or withdrawn applications can be reopened"); const from = app.status; app.status = "saved"; await app.save(); await ApplicationStatusEventModel.create({ tenantId, applicationId: app._id, from, to: "saved", at: new Date() }); ok(res, jobDto(app)); });
router.patch("/job-applications/:id", validate(jobIdParamsSchema, "params"), validate(jobUpdateSchema), async (req, res) => { const tenantId = getTenantId(req); const { id } = getValidated<{ id: string }>(res, "params"); const input = getValidated<ReturnType<typeof jobUpdateSchema.parse>>(res, "body"); const app = await JobApplicationModel.findOneAndUpdate({ _id: id, tenantId }, { $set: { ...input, ...(input.appliedAt ? { appliedAt: new Date(input.appliedAt) } : {}), ...(input.followUpAt ? { followUpAt: new Date(input.followUpAt) } : {}) } }, { new: true, runValidators: true }); if (!app) throw new ApiError(404, "NOT_FOUND", "Job application not found"); ok(res, jobDto(app)); });
router.delete("/job-applications/:id", validate(jobIdParamsSchema, "params"), async (req, res) => { const tenantId = getTenantId(req); const { id } = getValidated<{ id: string }>(res, "params"); const app = await JobApplicationModel.findOneAndDelete({ _id: id, tenantId }); if (!app) throw new ApiError(404, "NOT_FOUND", "Job application not found"); await Promise.all([ApplicationStatusEventModel.deleteMany({ tenantId, applicationId: id }), InterviewModel.deleteMany({ tenantId, applicationId: id }), OfferModel.deleteMany({ tenantId, applicationId: id }), ReminderModel.deleteMany({ tenantId, applicationId: id })]); res.status(204).end(); });
router.post("/job-applications/:id/archive", validate(jobIdParamsSchema, "params"), async (req, res) => { const tenantId = getTenantId(req); const { id } = getValidated<{ id: string }>(res, "params"); const app = await JobApplicationModel.findOneAndUpdate({ _id: id, tenantId }, { $set: { archivedAt: new Date() } }, { new: true }); if (!app) throw new ApiError(404, "NOT_FOUND", "Job application not found"); ok(res, jobDto(app)); });

type ChildKind = "interviews" | "offers" | "reminders";
const children = { interviews: { model: InterviewModel, schema: interviewCreateSchema }, offers: { model: OfferModel, schema: offerCreateSchema }, reminders: { model: ReminderModel, schema: reminderCreateSchema } } as const;
for (const kind of Object.keys(children) as ChildKind[]) {
  const { model, schema } = children[kind];
  const ChildModel: any = model;
  router.get(`/job-applications/:id/${kind}`, validate(jobIdParamsSchema, "params"), validate(trackerPagingSchema, "query"), async (req, res) => { const tenantId = getTenantId(req); const { id } = getValidated<{ id: string }>(res, "params"); const { page, limit } = getValidated<{ page: number; limit: number }>(res, "query"); await getApp(tenantId, id); const [items, total] = await Promise.all([ChildModel.find({ tenantId, applicationId: id }).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit), ChildModel.countDocuments({ tenantId, applicationId: id })]); ok(res, { items: items.map(recordDto), total, page, limit }); });
  router.post(`/job-applications/:id/${kind}`, validate(jobIdParamsSchema, "params"), validate(schema as ZodType<any>), async (req, res) => { const tenantId = getTenantId(req); const { id } = getValidated<{ id: string }>(res, "params"); await getApp(tenantId, id); const input = getValidated<Record<string, unknown>>(res, "body"); const item = await ChildModel.create({ ...input, tenantId, applicationId: id, ...(input.scheduledAt ? { scheduledAt: new Date(String(input.scheduledAt)) } : {}), ...(input.offerDate ? { offerDate: new Date(String(input.offerDate)) } : {}), ...(input.deadline ? { deadline: new Date(String(input.deadline)) } : {}), ...(input.followUpAt ? { followUpAt: new Date(String(input.followUpAt)) } : {}), ...(input.remindAt ? { remindAt: new Date(String(input.remindAt)) } : {}) }); res.status(201); ok(res, recordDto(item)); });
  router.patch(`/job-applications/:id/${kind}/:recordId`, validate(trackerRecordIdParamsSchema, "params"), validate(trackerRecordUpdateSchema), async (req, res) => { const tenantId = getTenantId(req); const { id, recordId } = getValidated<{ id: string; recordId: string }>(res, "params"); await getApp(tenantId, id); const input = getValidated<Record<string, unknown>>(res, "body"); const item = await ChildModel.findOneAndUpdate({ _id: recordId, tenantId, applicationId: id }, { $set: input }, { new: true, runValidators: true }); if (!item) throw new ApiError(404, "NOT_FOUND", `${kind.slice(0, -1)} not found`); ok(res, recordDto(item)); });
  router.delete(`/job-applications/:id/${kind}/:recordId`, validate(trackerRecordIdParamsSchema, "params"), async (req, res) => { const tenantId = getTenantId(req); const { id, recordId } = getValidated<{ id: string; recordId: string }>(res, "params"); await getApp(tenantId, id); const item = await ChildModel.findOneAndDelete({ _id: recordId, tenantId, applicationId: id }); if (!item) throw new ApiError(404, "NOT_FOUND", `${kind.slice(0, -1)} not found`); res.status(204).end(); });
}
export default router;
