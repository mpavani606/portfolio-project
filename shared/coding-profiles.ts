import { z } from "zod";
import { publicSlugParamsSchema } from "./portfolio.js";

export const codingProviders = [
  "github",
  "gitlab",
  "leetcode",
  "hackerrank",
  "codechef",
  "codeforces",
  "other",
] as const;
export const apiCodingProviders = ["github", "gitlab", "codeforces"] as const;
export const contributionTypes = ["pr", "issue", "merged", "review", "release", "other"] as const;
export const visibilitySchema = z.enum(["public", "private"]);

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid resource identifier");
const httpUrlSchema = z.string().trim().url().refine((value) => {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}, "URL must use HTTP or HTTPS");
const usernameSchema = z.string().trim().min(1).max(100).regex(/^[A-Za-z0-9_.-]+$/);

export const codingProfileStatsSchema = z.object({
  repositoryCount: z.number().int().min(0).optional(),
  publicRepositoryCount: z.number().int().min(0).optional(),
  followers: z.number().int().min(0).optional(),
  following: z.number().int().min(0).optional(),
  contributionCount: z.number().int().min(0).optional(),
  rating: z.number().optional(),
  maxRating: z.number().optional(),
  rank: z.string().trim().max(100).optional(),
  languages: z.array(z.object({
    name: z.string().trim().min(1).max(50),
    repositoryCount: z.number().int().min(0),
  })).max(50).optional(),
  latestRepositories: z.array(z.object({
    name: z.string().trim().min(1).max(150),
    url: httpUrlSchema,
    description: z.string().max(500).nullable().optional(),
    primaryLanguage: z.string().max(50).nullable().optional(),
    stars: z.number().int().min(0).optional(),
  })).max(10).optional(),
}).strict();

const codingProfileFields = {
  provider: z.enum(codingProviders),
  username: usernameSchema,
  profileUrl: httpUrlSchema,
  publicStats: codingProfileStatsSchema.default({}),
  visibility: visibilitySchema.default("public"),
};
function rejectManualStatsForApiProviders(
  value: { provider?: (typeof codingProviders)[number]; publicStats?: z.infer<typeof codingProfileStatsSchema> },
  context: z.RefinementCtx,
): void {
  if (
    value.provider
    && (apiCodingProviders as readonly string[]).includes(value.provider)
    && value.publicStats !== undefined
    && Object.keys(value.publicStats).length > 0
  ) {
    context.addIssue({
      code: "custom",
      path: ["publicStats"],
      message: "Stats for this provider are fetched from its official API",
    });
  }
}

export const codingProfileInputSchema = z.object(codingProfileFields)
  .superRefine(rejectManualStatsForApiProviders);
export const codingProfileUpdateSchema = z.object({
  ...codingProfileFields,
  publicStats: codingProfileStatsSchema,
  visibility: visibilitySchema,
}).partial()
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field")
  .superRefine(rejectManualStatsForApiProviders);

const contributionFields = {
  provider: z.enum(codingProviders),
  repository: z.string().trim().min(1).max(200),
  contributionType: z.enum(contributionTypes),
  title: z.string().trim().min(1).max(300),
  url: httpUrlSchema,
  role: z.string().trim().max(100).optional(),
  occurredAt: z.string().datetime({ offset: true }).transform((value) => new Date(value)),
  visibility: visibilitySchema.default("private"),
};
export const contributionInputSchema = z.object(contributionFields);
export const contributionUpdateSchema = z.object({
  ...contributionFields,
  visibility: visibilitySchema,
}).partial().refine((value) => Object.keys(value).length > 0, "Provide at least one field");

export const codingProfileIdParamsSchema = z.object({ id: objectIdSchema });
export const contributionIdParamsSchema = z.object({ id: objectIdSchema });
export const githubSyncInputSchema = z.object({
  username: usernameSchema.regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/),
});
export const publicCodingProfileParamsSchema = publicSlugParamsSchema;

export type CodingProfileInput = z.infer<typeof codingProfileInputSchema>;
export type CodingProfileUpdate = z.infer<typeof codingProfileUpdateSchema>;
export type ContributionInput = z.infer<typeof contributionInputSchema>;
export type ContributionUpdate = z.infer<typeof contributionUpdateSchema>;
