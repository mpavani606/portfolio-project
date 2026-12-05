import { z } from "zod";

const objectId = z.string().regex(/^[a-f\d]{24}$/i);
const dateString = z.string().datetime({ offset: true }).transform((value) => new Date(value));
const url = z.string().trim().url().refine((value) => ["http:", "https:"].includes(new URL(value).protocol));
export const articleSlugSchema = z.string().trim().toLowerCase().min(2).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const resumeInputSchema = z.object({
  label: z.string().trim().min(1).max(120),
  type: z.enum(["general", "frontend", "backend", "fullstack", "other"]),
  visibility: z.enum(["public", "private"]).default("private"),
});
export const resumeVisibilitySchema = z.object({ visibility: z.enum(["public", "private"]) });
export const resumeUpdateSchema = z.object({
  label: z.string().trim().min(1).max(120),
  type: z.enum(["general", "frontend", "backend", "fullstack", "other"]),
  visibility: z.enum(["public", "private"]),
}).partial().refine(
  (value) => Object.keys(value).length > 0,
  "Provide at least one field",
);

export const articleInputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  slug: articleSlugSchema,
  excerpt: z.string().trim().max(500).optional(),
  bodyMarkdown: z.string().min(1).max(100_000),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  status: z.enum(["draft", "scheduled", "published", "archived"]).default("draft"),
  scheduledAt: dateString.optional(),
  coverAsset: objectId.nullable().optional(),
  seo: z.object({
    title: z.string().trim().max(200).optional(),
    description: z.string().trim().max(500).optional(),
    ogImage: url.optional(),
  }).default({}),
}).superRefine((value, context) => {
  if (value.status === "scheduled" && !value.scheduledAt) {
    context.addIssue({ code: "custom", path: ["scheduledAt"], message: "scheduledAt is required for scheduled articles" });
  }
});
const articleUpdateFields = z.object({
  title: z.string().trim().min(1).max(200),
  slug: articleSlugSchema,
  excerpt: z.string().trim().max(500),
  bodyMarkdown: z.string().min(1).max(100_000),
  tags: z.array(z.string().trim().min(1).max(40)).max(20),
  status: z.enum(["draft", "scheduled", "published", "archived"]),
  scheduledAt: dateString,
  coverAsset: objectId.nullable(),
  seo: z.object({
    title: z.string().trim().max(200).optional(),
    description: z.string().trim().max(500).optional(),
    ogImage: url.optional(),
  }),
}).partial();
export const articleUpdateSchema = articleUpdateFields.superRefine((value, context) => {
  if (value.status === "scheduled" && !value.scheduledAt) {
    context.addIssue({ code: "custom", path: ["scheduledAt"], message: "scheduledAt is required for scheduled articles" });
  }
  if (Object.keys(value).length === 0) context.addIssue({ code: "custom", message: "Provide at least one field" });
});
export const articleStatusSchema = z.object({
  status: z.enum(["draft", "scheduled", "published", "archived"]),
  scheduledAt: dateString.optional(),
}).superRefine((value, context) => {
  if (value.status === "scheduled" && !value.scheduledAt) {
    context.addIssue({ code: "custom", path: ["scheduledAt"], message: "scheduledAt is required for scheduled articles" });
  }
});

export const testimonialInputSchema = z.object({
  authorName: z.string().trim().min(1).max(120),
  role: z.string().trim().max(120).optional(),
  company: z.string().trim().max(120).optional(),
  quote: z.string().trim().min(1).max(5000),
  date: dateString.optional(),
  permissionStatus: z.enum(["requested", "granted", "declined", "withdrawn"]).default("requested"),
  permissionNote: z.string().trim().max(2000).optional(),
  evidenceUrl: url.optional(),
  visibility: z.enum(["public", "private"]).default("private"),
});
export const testimonialUpdateSchema = testimonialInputSchema.partial().refine((value) => Object.keys(value).length > 0, "Provide at least one field");

export const guestbookCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  website: z.union([z.literal(""), url]).optional(),
  message: z.string().trim().min(1).max(500),
  honeypot: z.string().max(200).default(""),
  challenge: z.string().min(32).max(64),
});
export const guestbookIdParamsSchema = z.object({ id: objectId });
export const guestbookModerationSchema = z.object({
  moderationStatus: z.enum(["approve", "reject", "hide"]).transform((value) => ({ approve: "approved", reject: "rejected", hide: "hidden" } as const)[value]),
});
export const guestbookBulkSchema = z.object({
  ids: z.array(objectId).min(1).max(100),
  moderationStatus: z.enum(["approve", "reject", "hide"]).transform((value) => ({ approve: "approved", reject: "rejected", hide: "hidden" } as const)[value]),
});
export const publicArticleParamsSchema = z.object({ slug: z.string().min(3).max(30).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), articleSlug: articleSlugSchema });
export const contentIdParamsSchema = z.object({ id: objectId });
export const contentListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(100).optional(),
  status: z.enum(["draft", "scheduled", "published", "archived", "requested", "granted", "declined", "withdrawn", "pending", "approved", "rejected", "hidden", "public", "private"]).optional(),
  tag: z.string().trim().max(40).optional(),
});

export type ResumeInput = z.infer<typeof resumeInputSchema>;
export type ResumeUpdate = z.infer<typeof resumeUpdateSchema>;
export type ArticleInput = z.infer<typeof articleInputSchema>;
export type ArticleUpdate = z.infer<typeof articleUpdateSchema>;
export type TestimonialInput = z.infer<typeof testimonialInputSchema>;
export type TestimonialUpdate = z.infer<typeof testimonialUpdateSchema>;
export type GuestbookCreate = z.infer<typeof guestbookCreateSchema>;
