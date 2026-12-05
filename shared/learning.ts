import { z } from "zod";
import { publicSlugParamsSchema } from "./portfolio.js";

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid resource identifier");
const instantSchema = z.string().datetime({ offset: true }).transform((value) => new Date(value));
const visibilitySchema = z.enum(["public", "private"]);

function isIanaTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch (error) {
    if (error instanceof RangeError) {
      return false;
    }
    throw error;
  }
}

export const timeZoneSchema = z.string().trim().min(1).max(64).refine(
  isIanaTimeZone,
  "Use a valid IANA timezone",
);

const dateOrder = (
  value: { startAt?: Date; endAt?: Date; startedAt?: Date; completedAt?: Date },
  context: z.RefinementCtx,
): void => {
  if (value.startAt && value.endAt && value.endAt <= value.startAt) {
    context.addIssue({
      code: "custom",
      path: ["endAt"],
      message: "End time must be after start time",
    });
  }
  if (value.startedAt && value.completedAt && value.completedAt < value.startedAt) {
    context.addIssue({
      code: "custom",
      path: ["completedAt"],
      message: "Completion time cannot precede start time",
    });
  }
};

const activityFields = {
  title: z.string().trim().min(1).max(160),
  activityType: z.enum(["study", "course", "practice", "project", "reading", "other"]),
  startAt: instantSchema,
  endAt: instantSchema,
  allDay: z.boolean().default(false),
  timezone: timeZoneSchema,
  durationMinutes: z.number().int().min(1).max(100_800).optional(),
  completed: z.boolean().default(false),
  privateNotes: z.string().max(10_000).optional(),
  publicSummary: z.string().trim().max(2000).optional(),
  visibility: visibilitySchema.default("private"),
  skillId: objectIdSchema.nullable().optional(),
};

export const learningActivityInputSchema = z.object(activityFields).superRefine(dateOrder);
export const learningActivityUpdateSchema = z.object({
  ...activityFields,
  activityType: z.enum(["study", "course", "practice", "project", "reading", "other"]),
  allDay: z.boolean(),
  completed: z.boolean(),
  visibility: visibilitySchema,
}).partial().superRefine(dateOrder).refine(
  (value) => Object.keys(value).length > 0,
  "Provide at least one field",
);

const milestoneFields = {
  title: z.string().trim().min(1).max(160),
  provider: z.string().trim().max(160).optional(),
  status: z.enum(["planned", "in_progress", "completed"]).default("planned"),
  startedAt: instantSchema.optional(),
  completedAt: instantSchema.optional(),
  notes: z.string().max(10_000).optional(),
  publicSummary: z.string().trim().max(2000).optional(),
  relatedSkillIds: z.array(objectIdSchema).max(50).default([]),
  achievementId: objectIdSchema.nullable().optional(),
  visibility: visibilitySchema.default("private"),
};

export const learningMilestoneInputSchema = z.object(milestoneFields).superRefine(dateOrder);
export const learningMilestoneUpdateSchema = z.object({
  ...milestoneFields,
  status: z.enum(["planned", "in_progress", "completed"]),
  relatedSkillIds: z.array(objectIdSchema).max(50),
  visibility: visibilitySchema,
}).partial().superRefine(dateOrder).refine(
  (value) => Object.keys(value).length > 0,
  "Provide at least one field",
);

export const learningActivityListQuerySchema = z.object({
  from: instantSchema.optional(),
  to: instantSchema.optional(),
  type: z.enum(["study", "course", "practice", "project", "reading", "other"]).optional(),
  completed: z.enum(["true", "false"]).transform((value) => value === "true").optional(),
}).superRefine((value, context) => {
  if (value.from && value.to && value.to <= value.from) {
    context.addIssue({
      code: "custom",
      path: ["to"],
      message: "The to filter must be after from",
    });
  }
});

export const learningCalendarQuerySchema = z.object({
  month: z.string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use month format YYYY-MM")
    .refine((value) => Number(value.slice(0, 4)) >= 1000, "Year must be 1000 or later"),
  tz: timeZoneSchema.optional(),
});

export const learningTimeZoneUpdateSchema = z.object({ timezone: timeZoneSchema });

export const learningResourceIdParamsSchema = z.object({ id: objectIdSchema });
export const publicLearningParamsSchema = publicSlugParamsSchema;

export const skillLearningStatusSchema = z.object({
  status: z.enum(["learning", "practicing", "completed", "needs_refresh"]).optional(),
  lastPracticedAt: instantSchema.nullable().optional(),
  reviewAfterDays: z.number().int().min(1).max(3650).nullable().optional(),
}).refine((value) => Object.keys(value).length > 0, "Provide at least one field");

export type LearningActivityInput = z.infer<typeof learningActivityInputSchema>;
export type LearningActivityUpdate = z.infer<typeof learningActivityUpdateSchema>;
export type LearningActivityListQuery = z.infer<typeof learningActivityListQuerySchema>;
export type LearningMilestoneInput = z.infer<typeof learningMilestoneInputSchema>;
export type LearningMilestoneUpdate = z.infer<typeof learningMilestoneUpdateSchema>;
export type LearningCalendarQuery = z.infer<typeof learningCalendarQuerySchema>;
export type LearningTimeZoneUpdate = z.infer<typeof learningTimeZoneUpdateSchema>;
export type SkillLearningStatusInput = z.infer<typeof skillLearningStatusSchema>;
