import { Router } from "express";
import { publicRecruiterParamsSchema } from "../../../shared/career.js";
import { publicLookupRateLimit } from "../middleware/public-lookup-rate-limit.js";
import { getValidated, validate } from "../middleware/validate.js";
import { AchievementModel, CareerEntryModel, ProfileModel, ProjectModel, SkillModel } from "../models/portfolio.js";
import { RecruiterProfileModel } from "../models/career.js";
import { ResumeModel } from "../models/content-cms.js";
import { TenantModel } from "../models/tenant.js";
import { ApiError } from "../utils/api-error.js";
import { ok } from "../utils/response.js";

const router = Router();
router.get("/:slug/recruiter", publicLookupRateLimit, validate(publicRecruiterParamsSchema, "params"), async (_request, response) => {
  const { slug } = getValidated<{ slug: string }>(response, "params");
  const tenant = await TenantModel.findOne({ slug, status: "active" }).select("_id slug");
  if (!tenant) throw new ApiError(404, "NOT_FOUND", "Recruiter profile not found");
  const tenantId = tenant._id;
  const [profile, portfolio] = await Promise.all([
    RecruiterProfileModel.findOne({ tenantId, visibility: { $in: ["public", "unlisted"] } }),
    ProfileModel.findOne({ tenantId, publishState: "published" }).select("contactEmail socialLinks"),
  ]);
  if (!profile || !portfolio) throw new ApiError(404, "NOT_FOUND", "Recruiter profile not found");
  const [projects, skills, achievements, careerEntries, resumes] = await Promise.all([
    ProjectModel.find({ tenantId, _id: { $in: profile.selectedProjectIds }, publishState: "published" }).select("title slug summary techStack liveUrl repoUrl status"),
    SkillModel.find({ tenantId, _id: { $in: profile.selectedSkillIds }, publishState: "published" }).select("name category status"),
    AchievementModel.find({ tenantId, _id: { $in: profile.selectedAchievementIds }, publishState: "published", visibility: "public" }).select("title type issuer issueDate expiryDate verificationUrl"),
    CareerEntryModel.find({ tenantId, _id: { $in: profile.selectedCareerEntryIds }, publishState: "published" }).select("kind title organization startDate endDate description"),
    ResumeModel.find({ tenantId, _id: { $in: profile.allowedResumeIds }, visibility: "public" }).select("_id label type originalName sizeBytes mime version createdAt"),
  ]);
  const linkedin = portfolio.socialLinks.find((link) => {
    if (!/linkedin/i.test(link.label)) return false;
    try { return new URL(link.url).hostname.toLowerCase() === "linkedin.com" || new URL(link.url).hostname.toLowerCase() === "www.linkedin.com"; } catch { return false; }
  })?.url;
  const contact: Record<string, string> = {};
  if (profile.contactActions.email && portfolio.contactEmail) contact.email = portfolio.contactEmail;
  if (profile.contactActions.linkedinUrl && linkedin) contact.linkedinUrl = linkedin;
  if (profile.contactActions.phone && profile.contactPhone) contact.phone = profile.contactPhone;
  const dto = {
    summary: profile.summary, targetRoles: [...profile.targetRoles], workPreferences: profile.workPreferences,
    availability: profile.availability,
    projects: projects.map((item) => ({ title: item.title, slug: item.slug, summary: item.summary ?? null, techStack: item.techStack, liveUrl: item.liveUrl ?? null, repoUrl: item.repoUrl ?? null, status: item.status })),
    skills: skills.map((item) => ({ name: item.name, category: item.category ?? null, status: item.status })),
    achievements: achievements.map((item) => ({ title: item.title, type: item.type, issuer: item.issuer ?? null, issueDate: item.issueDate?.toISOString() ?? null, expiryDate: item.expiryDate?.toISOString() ?? null, verificationUrl: item.verificationUrl ?? null })),
    careerEntries: careerEntries.map((item) => ({ kind: item.kind, title: item.title, organization: item.organization ?? null, startDate: item.startDate?.toISOString() ?? null, endDate: item.endDate?.toISOString() ?? null, description: item.description ?? null })),
    resumes: resumes.map((item) => ({ id: item._id.toString(), label: item.label, type: item.type, downloadUrl: `/api/public/${tenant.slug}/resumes/${item._id.toString()}/download` })),
    contact, lastUpdated: profile.updatedAt.toISOString(),
  };
  ok(response, dto);
});
export default router;
