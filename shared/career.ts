import { z } from "zod";

const id = z.string().regex(/^[a-f\d]{24}$/i);
const url = z.string().url().refine((value) => ["http:", "https:"].includes(new URL(value).protocol));
export const recruiterProfileInputSchema = z.object({
  summary: z.string().trim().max(2000).default(""),
  targetRoles: z.array(z.string().trim().min(1).max(100)).max(20).default([]),
  workPreferences: z.object({
    workModes: z.array(z.enum(["remote", "hybrid", "onsite"])).max(3).default([]),
    employmentTypes: z.array(z.string().trim().min(1).max(60)).max(12).default([]),
    relocation: z.boolean().default(false), noticePeriod: z.string().trim().max(100).optional(),
  }).default({ workModes: [], employmentTypes: [], relocation: false }),
  availability: z.enum(["open", "passive", "not_looking"]).default("not_looking"),
  selectedProjectIds: z.array(id).max(100).default([]),
  selectedSkillIds: z.array(id).max(100).default([]),
  selectedAchievementIds: z.array(id).max(100).default([]),
  selectedCareerEntryIds: z.array(id).max(100).default([]),
  allowedResumeIds: z.array(id).max(20).default([]),
  contactPhone: z.string().trim().max(40).optional(),
  contactActions: z.object({ email: z.boolean().default(false), linkedinUrl: z.boolean().default(false), phone: z.boolean().default(false) }).default({ email: false, linkedinUrl: false, phone: false }),
  visibility: z.enum(["public", "unlisted", "private"]).default("private"),
});
export const careerAssessmentInputSchema = z.object({
  targetRole: z.enum(["frontend", "backend", "fullstack", "custom"]),
  answers: z.array(z.object({ criterionId: z.string().trim().min(1).max(80), level: z.number().int().min(0).max(3), evidenceRefs: z.array(z.string().trim().max(200)).max(20).default([]) })).max(50),
});
export const recommendationIdParamsSchema = z.object({ id });
export const recommendationUpdateSchema = z.object({ status: z.enum(["dismissed", "snoozed", "completed"]), snoozedUntil: z.string().datetime().optional() }).superRefine((value, ctx) => {
  if (value.status === "snoozed" && (!value.snoozedUntil || new Date(value.snoozedUntil) <= new Date())) ctx.addIssue({ code: "custom", message: "A future snoozedUntil date is required" });
});
export const publicRecruiterParamsSchema = z.object({ slug: z.string().trim().min(1).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) });
export const careerUrlSchema = url;
