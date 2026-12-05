import { Router } from "express";
import { Types } from "mongoose";
import { careerAssessmentInputSchema, recommendationIdParamsSchema, recommendationUpdateSchema, recruiterProfileInputSchema } from "../../../shared/career.js";
import { getValidated, validate } from "../middleware/validate.js";
import { AchievementModel, CareerEntryModel, ProjectModel, SkillModel } from "../models/portfolio.js";
import { CodingProfileModel } from "../models/coding-profiles.js";
import { ResumeModel } from "../models/content-cms.js";
import { CareerAssessmentModel, RecruiterProfileModel, RecommendationModel } from "../models/career.js";
import { readinessMethodology, rubricVersion, rubrics, scoreReadiness, type Role } from "../modules/career/rubrics/v1.js";
import { ApiError } from "../utils/api-error.js";
import { getTenantId } from "../utils/request-context.js";
import { ok } from "../utils/response.js";

const router = Router();
type ProfileInput = ReturnType<typeof recruiterProfileInputSchema.parse>;
type AssessmentInput = ReturnType<typeof careerAssessmentInputSchema.parse>;
const ownerProfileDto = (profile: InstanceType<typeof RecruiterProfileModel>) => ({
  id: profile._id.toString(), summary: profile.summary, targetRoles: profile.targetRoles,
  workPreferences: profile.workPreferences, availability: profile.availability,
  selectedProjectIds: profile.selectedProjectIds.map(String), selectedSkillIds: profile.selectedSkillIds.map(String),
  selectedAchievementIds: profile.selectedAchievementIds.map(String), selectedCareerEntryIds: profile.selectedCareerEntryIds.map(String),
  allowedResumeIds: profile.allowedResumeIds.map(String), contactPhone: profile.contactPhone ?? null,
  contactActions: profile.contactActions, visibility: profile.visibility, updatedAt: profile.updatedAt.toISOString(),
});
const assessmentDto = (assessment: InstanceType<typeof CareerAssessmentModel>) => ({
  id: assessment._id.toString(), targetRole: assessment.targetRole, rubricVersion: assessment.rubricVersion,
  answers: assessment.answers.map((answer) => ({ criterionId: answer.criterionId, title: answer.title, level: answer.level, source: answer.source, weight: answer.weight, evidenceRefs: answer.evidenceRefs })),
  readinessSummary: assessment.readinessSummary, assessedAt: assessment.assessedAt.toISOString(),
});

router.get("/recruiter-profile", async (request, response) => {
  const profile = await RecruiterProfileModel.findOne({ tenantId: getTenantId(request) }).select("+contactPhone");
  ok(response, profile ? ownerProfileDto(profile) : null);
});
router.put("/recruiter-profile", validate(recruiterProfileInputSchema), async (request, response) => {
  const tenantId = getTenantId(request);
  const input = getValidated<ProfileInput>(response, "body");
  const checks = [
    [ProjectModel, input.selectedProjectIds], [SkillModel, input.selectedSkillIds], [AchievementModel, input.selectedAchievementIds],
    [CareerEntryModel, input.selectedCareerEntryIds], [ResumeModel, input.allowedResumeIds],
  ] as const;
  for (const [model, ids] of checks) {
    if (ids.length && await model.countDocuments({ tenantId, _id: { $in: ids } }) !== new Set(ids).size) throw new ApiError(400, "VALIDATION_ERROR", "A selected resource does not belong to this workspace");
  }
  const profile = await RecruiterProfileModel.findOneAndUpdate({ tenantId }, { $set: { ...input, tenantId } }, { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }).select("+contactPhone");
  response.status(200); ok(response, ownerProfileDto(profile));
});

router.get("/career-assessments", async (request, response) => {
  const assessments = await CareerAssessmentModel.find({ tenantId: getTenantId(request) }).sort({ assessedAt: -1 }).limit(100);
  ok(response, assessments.map(assessmentDto));
});
router.post("/career-assessments", validate(careerAssessmentInputSchema), async (request, response) => {
  const tenantId = getTenantId(request);
  const input = getValidated<AssessmentInput>(response, "body");
  const criteria = rubrics[input.targetRole as Role];
  const selfCriteria = new Map(criteria.filter((criterion) => criterion.source === "self_reported").map((criterion) => [criterion.id, criterion]));
  const submitted = new Map(input.answers.map((answer) => [answer.criterionId, answer]));
  if (submitted.size !== input.answers.length || [...submitted.keys()].some((id) => !selfCriteria.has(id))) throw new ApiError(400, "VALIDATION_ERROR", "Answers must use unique self-reported criteria from the selected rubric");
  const [publishedProjects, projectsWithLive, practicingSkills, activeResume, codingProfiles] = await Promise.all([
    ProjectModel.countDocuments({ tenantId, publishState: "published" }),
    ProjectModel.countDocuments({ tenantId, publishState: "published", liveUrl: { $exists: true, $ne: "" } }),
    SkillModel.countDocuments({ tenantId, status: "practicing" }),
    ResumeModel.exists({ tenantId, isActive: true }),
    CodingProfileModel.countDocuments({ tenantId }),
  ]);
  const toLevel = (count: number) => count === 0 ? 0 : count === 1 ? 1 : count <= 3 ? 2 : 3;
  const importedLevels: Record<string, number> = { "skills-practice": toLevel(practicingSkills), "published-projects": toLevel(publishedProjects), "live-projects": toLevel(projectsWithLive), resume: activeResume ? 3 : 0, "coding-profiles": toLevel(codingProfiles) };
  const answers = criteria.map((criterion) => {
    if (criterion.source === "imported") return { criterionId: criterion.id, title: criterion.title, weight: criterion.weight, level: importedLevels[criterion.id] ?? 0, source: "imported" as const, evidenceRefs: [] };
    const answer = submitted.get(criterion.id);
    return { criterionId: criterion.id, title: criterion.title, weight: criterion.weight, level: answer?.level ?? 0, source: "self_reported" as const, evidenceRefs: answer?.evidenceRefs ?? [] };
  });
  const readinessSummary = scoreReadiness(answers, criteria);
  readinessSummary.methodology = readinessMethodology;
  const assessment = await CareerAssessmentModel.create({ tenantId, targetRole: input.targetRole, rubricVersion, answers, readinessSummary, assessedAt: new Date() });
  response.status(201); ok(response, assessmentDto(assessment));
});

async function refreshRecommendations(tenantId: Types.ObjectId) {
  const [projects, resume, practicingSkills] = await Promise.all([
    ProjectModel.find({ tenantId, publishState: "published", $or: [{ liveUrl: { $exists: false } }, { liveUrl: "" }] }).select("_id title"),
    ResumeModel.exists({ tenantId, isActive: true }),
    SkillModel.countDocuments({ tenantId, status: "practicing" }),
  ]);
  const recommendations: Array<Omit<import("../models/career.js").Recommendation, "tenantId" | "_id">> = [];
  for (const project of projects) recommendations.push({ ruleKey: `project-live-demo:${project._id}`, category: "projects", reason: `Published project “${project.title}” has no live demo link. Add one so visitors can try it.`, actionUrl: `/dashboard/projects/${project._id}/edit`, priority: 80, status: "open", generatedAt: new Date() });
  if (!resume) recommendations.push({ ruleKey: "resume-missing", category: "resume", reason: "No active resume is uploaded. Add a current resume to complete your profile.", actionUrl: "/dashboard/resumes", priority: 90, status: "open", generatedAt: new Date() });
  if (practicingSkills === 0) recommendations.push({ ruleKey: "skill-not-practicing", category: "skills", reason: "No skill is marked as practicing. Update a skill to reflect your current learning.", actionUrl: "/dashboard/skills", priority: 50, status: "open", generatedAt: new Date() });
  for (const item of recommendations) await RecommendationModel.updateOne({ tenantId, ruleKey: item.ruleKey }, { $setOnInsert: { status: "open", generatedAt: item.generatedAt }, $set: { category: item.category, reason: item.reason, actionUrl: item.actionUrl, priority: item.priority } }, { upsert: true });
  const activeRuleKeys = recommendations.map((item) => item.ruleKey);
  await RecommendationModel.updateMany({ tenantId, status: "open", ruleKey: { $nin: activeRuleKeys } }, { $set: { status: "completed" } });
  if (activeRuleKeys.length) await RecommendationModel.updateMany({ tenantId, status: "snoozed", ruleKey: { $nin: activeRuleKeys } }, { $set: { status: "completed" }, $unset: { snoozedUntil: 1 } });
  await RecommendationModel.updateMany({ tenantId, status: "snoozed", snoozedUntil: { $lte: new Date() } }, { $set: { status: "open" }, $unset: { snoozedUntil: 1 } });
}
router.get("/recommendations", async (request, response) => {
  const tenantId = getTenantId(request); await refreshRecommendations(tenantId);
  const records = await RecommendationModel.find({ tenantId }).sort({ status: 1, priority: -1, generatedAt: -1 });
  ok(response, records.map((record) => ({ id: record._id.toString(), ruleKey: record.ruleKey, category: record.category, reason: record.reason, actionUrl: record.actionUrl, priority: record.priority, status: record.status, snoozedUntil: record.snoozedUntil?.toISOString() ?? null, generatedAt: record.generatedAt.toISOString() })));
});
router.post("/recommendations/refresh", async (request, response) => { await refreshRecommendations(getTenantId(request)); response.status(200); ok(response, { refreshed: true }); });
router.patch("/recommendations/:id", validate(recommendationIdParamsSchema, "params"), validate(recommendationUpdateSchema), async (request, response) => {
  const tenantId = getTenantId(request); const { id } = getValidated<{ id: string }>(response, "params");
  const input = getValidated<{ status: "dismissed" | "snoozed" | "completed"; snoozedUntil?: string }>(response, "body");
  const updated = await RecommendationModel.findOneAndUpdate({ _id: id, tenantId }, { $set: { status: input.status, ...(input.status === "snoozed" ? { snoozedUntil: new Date(input.snoozedUntil!) } : {}) }, ...(input.status === "snoozed" ? {} : { $unset: { snoozedUntil: 1 } }) }, { new: true, runValidators: true });
  if (!updated) throw new ApiError(404, "NOT_FOUND", "Recommendation not found");
  ok(response, { id: updated._id.toString(), ruleKey: updated.ruleKey, category: updated.category, reason: updated.reason, actionUrl: updated.actionUrl, priority: updated.priority, status: updated.status, snoozedUntil: updated.snoozedUntil?.toISOString() ?? null, generatedAt: updated.generatedAt.toISOString() });
});
export default router;
