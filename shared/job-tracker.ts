import { z } from "zod";

export const jobStatusTransitions = {
  saved: ["preparing", "applied", "withdrawn"],
  preparing: ["applied", "withdrawn"],
  applied: ["screening", "interviewing", "assessment", "rejected", "withdrawn"],
  screening: ["interviewing", "assessment", "rejected", "withdrawn"],
  interviewing: ["assessment", "offer", "rejected", "withdrawn"],
  assessment: ["interviewing", "offer", "rejected", "withdrawn"],
  offer: ["rejected", "withdrawn"],
  rejected: [],
  withdrawn: [],
} as const;

const id = z.string().regex(/^[a-f\d]{24}$/i);
const date = z.string().datetime({ offset: true });
const timeZone = z.string().refine((value) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}, "Invalid IANA timezone");
export const jobIdParamsSchema = z.object({ id });
export const jobCreateSchema = z.object({ company: z.string().trim().min(1).max(160), roleTitle: z.string().trim().min(1).max(160), jobUrl: z.string().url().optional(), source: z.enum(["linkedin", "company_site", "referral", "job_board", "other"]), location: z.string().trim().max(160).optional(), workMode: z.enum(["remote", "hybrid", "onsite"]).optional(), appliedAt: date.optional(), status: z.enum(["saved", "preparing", "applied", "screening", "interviewing", "assessment", "offer", "rejected", "withdrawn"]).default("saved"), priority: z.enum(["low", "medium", "high"]).default("medium"), contactName: z.string().trim().max(160).optional(), contactEmail: z.string().email().optional(), followUpAt: date.optional(), privateNotes: z.string().max(10000).optional() }).strict();
export const jobUpdateSchema = jobCreateSchema.partial().omit({ status: true }).strict();
export const jobStatusSchema = z.object({ status: z.enum(["saved", "preparing", "applied", "screening", "interviewing", "assessment", "offer", "rejected", "withdrawn"]), appliedAt: date.optional() }).strict();
export const jobQuerySchema = z.object({ status: z.enum(["saved", "preparing", "applied", "screening", "interviewing", "assessment", "offer", "rejected", "withdrawn"]).optional(), priority: z.enum(["low", "medium", "high"]).optional(), source: z.enum(["linkedin", "company_site", "referral", "job_board", "other"]).optional(), q: z.string().trim().max(120).optional(), from: date.optional(), to: date.optional(), archived: z.enum(["true", "false"]).default("false"), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(25) }).strict().superRefine((value, context) => {
  if (value.from && value.to && Date.parse(value.from) > Date.parse(value.to)) {
    context.addIssue({ code: "custom", path: ["to"], message: "Must be on or after from" });
  }
});
export const interviewCreateSchema = z.object({ round: z.string().trim().min(1).max(120), format: z.enum(["phone", "video", "onsite", "assessment", "other"]), scheduledAt: date, timezone: timeZone, interviewer: z.string().trim().max(160).optional(), preparation: z.array(z.object({ text: z.string().trim().min(1).max(500), done: z.boolean().default(false) }).strict()).max(30).default([]), privateNotes: z.string().max(10000).optional(), outcome: z.enum(["pending", "passed", "failed", "cancelled"]).default("pending"), followUpAt: date.optional() }).strict();
export const interviewUpdateSchema = z.object({
  round: z.string().trim().min(1).max(120).optional(),
  format: z.enum(["phone", "video", "onsite", "assessment", "other"]).optional(),
  scheduledAt: date.optional(),
  timezone: timeZone.optional(),
  interviewer: z.string().trim().max(160).optional(),
  preparation: z.array(z.object({
    text: z.string().trim().min(1).max(500),
    done: z.boolean(),
  }).strict()).max(30).optional(),
  privateNotes: z.string().max(10000).optional(),
  outcome: z.enum(["pending", "passed", "failed", "cancelled"]).optional(),
  followUpAt: date.optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "Provide at least one field");
export const offerCreateSchema = z.object({ offerDate: date, deadline: date.optional(), privateCompensation: z.object({ amount: z.number().nonnegative().optional(), currency: z.string().trim().length(3).optional(), notes: z.string().max(2000).optional() }).strict().optional(), decision: z.enum(["pending", "negotiating", "accepted", "declined"]).default("pending"), notes: z.string().max(10000).optional() }).strict();
export const offerUpdateSchema = z.object({
  offerDate: date.optional(),
  deadline: date.optional(),
  privateCompensation: z.object({
    amount: z.number().nonnegative().optional(),
    currency: z.string().trim().length(3).optional(),
    notes: z.string().max(2000).optional(),
  }).strict().optional(),
  decision: z.enum(["pending", "negotiating", "accepted", "declined"]).optional(),
  notes: z.string().max(10000).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "Provide at least one field");
export const reminderCreateSchema = z.object({ kind: z.enum(["follow_up", "interview", "offer_deadline"]), remindAt: date, dedupeKey: z.string().trim().min(1).max(180) }).strict();
export const reminderUpdateSchema = z.object({
  kind: z.enum(["follow_up", "interview", "offer_deadline"]).optional(),
  remindAt: date.optional(),
  dedupeKey: z.string().trim().min(1).max(180).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "Provide at least one field");
export const trackerRecordIdParamsSchema = z.object({ id, recordId: id });
export const trackerExportQuerySchema = z.object({ includeNotes: z.enum(["true", "false"]).default("false") }).strict();
export const trackerPagingSchema = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(25) }).strict();
