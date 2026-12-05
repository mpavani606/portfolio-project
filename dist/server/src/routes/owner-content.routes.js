import { Router } from "express";
import { randomBytes } from "node:crypto";
import { Types } from "mongoose";
import { z } from "zod";
import { achievementInputSchema, achievementUpdateSchema, badgeAwardInputSchema, badgeDefinitionInputSchema, badgeDefinitionUpdateSchema, badgeRevokeSchema, careerEntryInputSchema, careerEntryUpdateSchema, contactMessageStatusSchema, goalInputSchema, goalUpdateSchema, profileInputSchema, projectInputSchema, projectUpdateSchema, projectMilestoneInputSchema, projectMilestoneUpdateSchema, projectReleaseInputSchema, projectReleaseUpdateSchema, reorderHistorySchema, reorderProjectsSchema, resourceIdParamsSchema, resourceListQuerySchema, skillInputSchema, skillUpdateSchema, publishStateInputSchema, } from "../../../shared/portfolio.js";
import { validate, getValidated } from "../middleware/validate.js";
import { AchievementModel, BadgeAwardModel, BadgeDefinitionModel, CareerEntryModel, ContactMessageModel, GoalModel, ProfileModel, ProjectModel, ProjectMilestoneModel, ProjectReleaseModel, SkillModel, } from "../models/portfolio.js";
import { achievementOwnerDto, badgeAwardOwnerDto, badgeDefinitionOwnerDto, careerEntryOwnerDto, contactMessageOwnerDto, goalOwnerDto, profileOwnerDto, projectOwnerDto, projectMilestoneOwnerDto, projectReleaseOwnerDto, skillOwnerDto, } from "../modules/portfolio/serializers.js";
import { registerOwnerResource } from "../modules/portfolio/owner-resource.js";
import { assertTenantAssets, assertTenantProjects } from "../modules/portfolio/relations.js";
import { ApiError } from "../utils/api-error.js";
import { getTenantId } from "../utils/request-context.js";
import { ok } from "../utils/response.js";
import { tenantScoped } from "../utils/tenant-scoped.js";
const router = Router();
function objectId(id) {
    return id === null || id === undefined ? null : new Types.ObjectId(id);
}
function duplicateAsConflict(error, field) {
    if (typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === 11000) {
        throw new ApiError(409, "CONFLICT", "A resource with that unique value already exists", {
            [field]: ["This value is already in use"],
        });
    }
    throw error;
}
function assertDateOrder(startDate, endDate, endField, endLabel) {
    if (startDate && endDate && endDate < startDate) {
        throw new ApiError(400, "VALIDATION_ERROR", `${endLabel} cannot precede its start date`, {
            [endField]: [`${endLabel} cannot precede its start date`],
        });
    }
}
router.get("/profile", async (request, response) => {
    const tenantId = getTenantId(request);
    const profile = await ProfileModel.findOne({ tenantId });
    if (!profile) {
        throw new ApiError(404, "NOT_FOUND", "Profile not found");
    }
    ok(response, profileOwnerDto(profile));
});
router.put("/profile", validate(profileInputSchema), async (request, response) => {
    const tenantId = getTenantId(request);
    const input = getValidated(response, "body");
    await assertTenantAssets(tenantId, [input.avatarAsset]);
    const { avatarAsset, ...fields } = input;
    try {
        const profile = await ProfileModel.findOneAndUpdate({ tenantId }, {
            $set: { ...fields, avatarAsset: objectId(avatarAsset) },
            $setOnInsert: { tenantId },
        }, { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true });
        if (!profile) {
            throw new Error("Profile upsert did not return a document");
        }
        ok(response, profileOwnerDto(profile));
    }
    catch (error) {
        duplicateAsConflict(error, "profile");
    }
});
router.patch("/profile/publish", validate(publishStateInputSchema), async (request, response) => {
    const tenantId = getTenantId(request);
    const { publishState } = getValidated(response, "body");
    const profile = await ProfileModel.findOneAndUpdate({ tenantId }, { $set: { publishState } }, { new: true, runValidators: true });
    if (!profile) {
        throw new ApiError(404, "NOT_FOUND", "Profile not found");
    }
    ok(response, profileOwnerDto(profile));
});
router.patch("/projects/reorder", validate(reorderProjectsSchema), async (request, response) => {
    const tenantId = getTenantId(request);
    const { projects } = getValidated(response, "body");
    const ids = projects.map(({ id }) => id);
    if (new Set(ids).size !== ids.length) {
        throw new ApiError(400, "VALIDATION_ERROR", "Project IDs must be unique", {
            projects: ["Do not include the same project more than once"],
        });
    }
    const count = await ProjectModel.countDocuments({
        tenantId,
        _id: { $in: ids.map((id) => new Types.ObjectId(id)) },
    });
    if (count !== ids.length) {
        throw new ApiError(404, "NOT_FOUND", "One or more projects were not found in this workspace");
    }
    const scoped = tenantScoped(ProjectModel);
    await Promise.all(projects.map(({ id, sortOrder }) => scoped.updateById(tenantId, id, { sortOrder })));
    const updated = await scoped.find(tenantId, { _id: { $in: ids } }).sort({ sortOrder: 1 }).exec();
    ok(response, updated.map(projectOwnerDto));
});
registerOwnerResource(router, {
    path: "/projects",
    model: ProjectModel,
    createSchema: projectInputSchema,
    updateSchema: projectUpdateSchema,
    toCreate: (input) => {
        const { coverAsset, screenshots, ...fields } = input;
        return {
            ...fields,
            coverAsset: objectId(coverAsset),
            screenshots: screenshots.map((id) => new Types.ObjectId(id)),
        };
    },
    toUpdate: (input) => {
        const { coverAsset, screenshots, ...fields } = input;
        return {
            ...fields,
            ...(coverAsset !== undefined ? { coverAsset: objectId(coverAsset) } : {}),
            ...(screenshots !== undefined
                ? { screenshots: screenshots.map((id) => new Types.ObjectId(id)) }
                : {}),
        };
    },
    serialize: projectOwnerDto,
    searchFields: ["title", "summary", "description", "techStack"],
    sortFields: { createdAt: "createdAt", title: "title", sortOrder: "sortOrder", status: "status" },
    statusField: "status",
    statusValues: ["planning", "development", "testing", "completed", "on_hold", "cancelled"],
    uniqueField: "slug",
    defaultSort: { sortOrder: 1, createdAt: -1 },
    beforeCreate: (tenantId, input) => assertTenantAssets(tenantId, [input.coverAsset, ...input.screenshots]),
    beforeUpdate: (tenantId, input) => assertTenantAssets(tenantId, [
        input.coverAsset,
        ...(input.screenshots ?? []),
    ]),
    beforeDelete: async (tenantId, id) => {
        await Promise.all([
            SkillModel.updateMany({ tenantId }, { $pull: { evidenceProjectIds: new Types.ObjectId(id) } }),
            ProjectMilestoneModel.deleteMany({ tenantId, projectId: new Types.ObjectId(id) }),
            ProjectReleaseModel.deleteMany({ tenantId, projectId: new Types.ObjectId(id) }),
        ]);
    },
});
registerOwnerResource(router, {
    path: "/skills",
    model: SkillModel,
    createSchema: skillInputSchema,
    updateSchema: skillUpdateSchema,
    toCreate: (input) => ({
        ...input,
        evidenceProjectIds: input.evidenceProjectIds.map((id) => new Types.ObjectId(id)),
    }),
    toUpdate: (input) => {
        const { evidenceProjectIds, ...fields } = input;
        return {
            ...fields,
            ...(evidenceProjectIds
                ? { evidenceProjectIds: evidenceProjectIds.map((id) => new Types.ObjectId(id)) }
                : {}),
        };
    },
    serialize: skillOwnerDto,
    searchFields: ["name", "category"],
    sortFields: { createdAt: "createdAt", name: "name", category: "category" },
    statusField: "status",
    statusValues: ["learning", "practicing", "completed", "needs_refresh"],
    beforeCreate: (tenantId, input) => assertTenantProjects(tenantId, input.evidenceProjectIds),
    beforeUpdate: (tenantId, input) => assertTenantProjects(tenantId, input.evidenceProjectIds ?? []),
});
registerOwnerResource(router, {
    path: "/achievements",
    model: AchievementModel,
    createSchema: achievementInputSchema,
    updateSchema: achievementUpdateSchema,
    toCreate: (input) => {
        const { evidenceAsset, ...fields } = input;
        return {
            ...fields,
            evidenceAsset: objectId(evidenceAsset),
            verificationStatus: input.evidenceAsset || input.verificationUrl
                ? "evidence_provided"
                : "owner_entered",
        };
    },
    toUpdate: (input) => {
        const { evidenceAsset, ...fields } = input;
        return {
            ...fields,
            ...(evidenceAsset !== undefined ? { evidenceAsset: objectId(evidenceAsset) } : {}),
            ...(input.evidenceAsset || input.verificationUrl
                ? { verificationStatus: "evidence_provided" }
                : {}),
        };
    },
    serialize: achievementOwnerDto,
    searchFields: ["title", "issuer", "credentialId"],
    sortFields: { createdAt: "createdAt", title: "title", issueDate: "issueDate" },
    statusField: "visibility",
    statusValues: ["public", "private"],
    beforeCreate: (tenantId, input) => assertTenantAssets(tenantId, [input.evidenceAsset]),
    beforeUpdate: async (tenantId, input, id) => {
        await assertTenantAssets(tenantId, [input.evidenceAsset]);
        const existing = await AchievementModel.findOne({ _id: id, tenantId })
            .select("issueDate expiryDate");
        assertDateOrder(input.issueDate ?? existing?.issueDate, input.expiryDate ?? existing?.expiryDate, "expiryDate", "Expiry date");
    },
});
registerOwnerResource(router, {
    path: "/career",
    model: CareerEntryModel,
    createSchema: careerEntryInputSchema,
    updateSchema: careerEntryUpdateSchema,
    toCreate: (input) => input,
    toUpdate: (input) => input,
    serialize: careerEntryOwnerDto,
    searchFields: ["title", "organization", "description"],
    sortFields: { createdAt: "createdAt", title: "title", startDate: "startDate" },
    statusField: "kind",
    statusValues: ["education", "experience", "learning"],
    defaultSort: { startDate: -1, createdAt: -1 },
    beforeUpdate: async (tenantId, input, id) => {
        const existing = await CareerEntryModel.findOne({ _id: id, tenantId })
            .select("startDate endDate");
        assertDateOrder(input.startDate ?? existing?.startDate, input.endDate ?? existing?.endDate, "endDate", "End date");
    },
});
registerOwnerResource(router, {
    path: "/goals",
    model: GoalModel,
    createSchema: goalInputSchema,
    updateSchema: goalUpdateSchema,
    toCreate: (input) => input,
    toUpdate: (input) => input,
    serialize: goalOwnerDto,
    searchFields: ["title", "description", "relatedTechnologies"],
    sortFields: { createdAt: "createdAt", title: "title", targetDate: "targetDate" },
    statusField: "status",
    statusValues: ["not_started", "in_progress", "completed", "on_hold"],
});
const objectIdParam = z.string().regex(/^[a-f\d]{24}$/i, "Invalid resource identifier");
async function assertOwnedProject(tenantId, projectId) {
    const project = await ProjectModel.findOne({ _id: projectId, tenantId }).select("_id");
    if (!project) {
        throw new ApiError(404, "NOT_FOUND", "Project not found");
    }
    return project;
}
router.get("/projects/:projectId/milestones", validate(z.object({ projectId: objectIdParam }), "params"), async (request, response) => {
    const tenantId = getTenantId(request);
    const { projectId } = getValidated(response, "params");
    await assertOwnedProject(tenantId, projectId);
    const milestones = await ProjectMilestoneModel.find({ tenantId, projectId })
        .sort({ sortOrder: 1, date: 1, createdAt: 1 });
    ok(response, milestones.map(projectMilestoneOwnerDto));
});
router.post("/projects/:projectId/milestones", validate(z.object({ projectId: objectIdParam }), "params"), validate(projectMilestoneInputSchema), async (request, response) => {
    const tenantId = getTenantId(request);
    const { projectId } = getValidated(response, "params");
    await assertOwnedProject(tenantId, projectId);
    const input = getValidated(response, "body");
    const milestone = await ProjectMilestoneModel.create({
        tenantId,
        projectId: new Types.ObjectId(projectId),
        ...input,
        publishState: "published",
    });
    response.status(201);
    ok(response, projectMilestoneOwnerDto(milestone));
});
router.patch("/projects/:projectId/milestones/reorder", validate(z.object({ projectId: objectIdParam }), "params"), validate(reorderHistorySchema), async (request, response) => {
    const tenantId = getTenantId(request);
    const { projectId } = getValidated(response, "params");
    await assertOwnedProject(tenantId, projectId);
    const { items } = getValidated(response, "body");
    if (new Set(items.map((item) => item.id)).size !== items.length) {
        throw new ApiError(400, "VALIDATION_ERROR", "Milestone IDs must be unique", {
            items: ["Do not include the same milestone more than once"],
        });
    }
    const ids = items.map((item) => new Types.ObjectId(item.id));
    const count = await ProjectMilestoneModel.countDocuments({ tenantId, projectId, _id: { $in: ids } });
    if (count !== items.length) {
        throw new ApiError(404, "NOT_FOUND", "One or more milestones were not found");
    }
    await Promise.all(items.map((item) => ProjectMilestoneModel.updateOne({ _id: item.id, tenantId, projectId }, { $set: { sortOrder: item.sortOrder } })));
    const milestones = await ProjectMilestoneModel.find({ tenantId, projectId })
        .sort({ sortOrder: 1, date: 1 });
    ok(response, milestones.map(projectMilestoneOwnerDto));
});
router.patch("/projects/:projectId/milestones/:milestoneId", validate(z.object({ projectId: objectIdParam, milestoneId: objectIdParam }), "params"), validate(projectMilestoneUpdateSchema), async (request, response) => {
    const tenantId = getTenantId(request);
    const { projectId, milestoneId } = getValidated(response, "params");
    await assertOwnedProject(tenantId, projectId);
    const input = getValidated(response, "body");
    const milestone = await ProjectMilestoneModel.findOneAndUpdate({ _id: milestoneId, tenantId, projectId }, { $set: input }, { new: true, runValidators: true });
    if (!milestone) {
        throw new ApiError(404, "NOT_FOUND", "Milestone not found");
    }
    ok(response, projectMilestoneOwnerDto(milestone));
});
router.patch("/projects/:projectId/milestones/reorder", validate(z.object({ projectId: objectIdParam }), "params"), validate(reorderHistorySchema), async (request, response) => {
    const tenantId = getTenantId(request);
    const { projectId } = getValidated(response, "params");
    await assertOwnedProject(tenantId, projectId);
    const { items } = getValidated(response, "body");
    if (new Set(items.map((item) => item.id)).size !== items.length) {
        throw new ApiError(400, "VALIDATION_ERROR", "Milestone IDs must be unique", {
            items: ["Do not include the same milestone more than once"],
        });
    }
    const ids = items.map((item) => new Types.ObjectId(item.id));
    const count = await ProjectMilestoneModel.countDocuments({ tenantId, projectId, _id: { $in: ids } });
    if (count !== items.length) {
        throw new ApiError(404, "NOT_FOUND", "One or more milestones were not found");
    }
    await Promise.all(items.map((item) => ProjectMilestoneModel.updateOne({ _id: item.id, tenantId, projectId }, { $set: { sortOrder: item.sortOrder } })));
    const milestones = await ProjectMilestoneModel.find({ tenantId, projectId })
        .sort({ sortOrder: 1, date: 1 });
    ok(response, milestones.map(projectMilestoneOwnerDto));
});
router.delete("/projects/:projectId/milestones/:milestoneId", validate(z.object({ projectId: objectIdParam, milestoneId: objectIdParam }), "params"), async (request, response) => {
    const tenantId = getTenantId(request);
    const { projectId, milestoneId } = getValidated(response, "params");
    await assertOwnedProject(tenantId, projectId);
    const result = await ProjectMilestoneModel.deleteOne({ _id: milestoneId, tenantId, projectId });
    if (result.deletedCount === 0) {
        throw new ApiError(404, "NOT_FOUND", "Milestone not found");
    }
    ok(response, { deleted: true });
});
router.get("/projects/:projectId/releases", validate(z.object({ projectId: objectIdParam }), "params"), async (request, response) => {
    const tenantId = getTenantId(request);
    const { projectId } = getValidated(response, "params");
    await assertOwnedProject(tenantId, projectId);
    const releases = await ProjectReleaseModel.find({ tenantId, projectId })
        .sort({ sortOrder: 1, releaseDate: -1, createdAt: -1 });
    ok(response, releases.map(projectReleaseOwnerDto));
});
router.post("/projects/:projectId/releases", validate(z.object({ projectId: objectIdParam }), "params"), validate(projectReleaseInputSchema), async (request, response) => {
    const tenantId = getTenantId(request);
    const { projectId } = getValidated(response, "params");
    await assertOwnedProject(tenantId, projectId);
    const input = getValidated(response, "body");
    try {
        const release = await ProjectReleaseModel.create({
            tenantId,
            projectId: new Types.ObjectId(projectId),
            ...input,
            normalizedVersion: input.version.toLowerCase(),
            publishState: "published",
        });
        response.status(201);
        ok(response, projectReleaseOwnerDto(release));
    }
    catch (error) {
        if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
            throw new ApiError(409, "CONFLICT", "A release with that version already exists", {
                version: ["This value is already in use"],
            });
        }
        throw error;
    }
});
router.patch("/projects/:projectId/releases/reorder", validate(z.object({ projectId: objectIdParam }), "params"), validate(reorderHistorySchema), async (request, response) => {
    const tenantId = getTenantId(request);
    const { projectId } = getValidated(response, "params");
    await assertOwnedProject(tenantId, projectId);
    const { items } = getValidated(response, "body");
    if (new Set(items.map((item) => item.id)).size !== items.length) {
        throw new ApiError(400, "VALIDATION_ERROR", "Release IDs must be unique", {
            items: ["Do not include the same release more than once"],
        });
    }
    const ids = items.map((item) => new Types.ObjectId(item.id));
    const count = await ProjectReleaseModel.countDocuments({ tenantId, projectId, _id: { $in: ids } });
    if (count !== items.length) {
        throw new ApiError(404, "NOT_FOUND", "One or more releases were not found");
    }
    await Promise.all(items.map((item) => ProjectReleaseModel.updateOne({ _id: item.id, tenantId, projectId }, { $set: { sortOrder: item.sortOrder } })));
    const releases = await ProjectReleaseModel.find({ tenantId, projectId })
        .sort({ sortOrder: 1, releaseDate: -1 });
    ok(response, releases.map(projectReleaseOwnerDto));
});
router.patch("/projects/:projectId/releases/:releaseId", validate(z.object({ projectId: objectIdParam, releaseId: objectIdParam }), "params"), validate(projectReleaseUpdateSchema), async (request, response) => {
    const tenantId = getTenantId(request);
    const { projectId, releaseId } = getValidated(response, "params");
    await assertOwnedProject(tenantId, projectId);
    const input = getValidated(response, "body");
    try {
        const release = await ProjectReleaseModel.findOneAndUpdate({ _id: releaseId, tenantId, projectId }, {
            $set: {
                ...input,
                ...(input.version ? { normalizedVersion: input.version.toLowerCase() } : {}),
            },
        }, { new: true, runValidators: true });
        if (!release) {
            throw new ApiError(404, "NOT_FOUND", "Release not found");
        }
        ok(response, projectReleaseOwnerDto(release));
    }
    catch (error) {
        if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
            throw new ApiError(409, "CONFLICT", "A release with that version already exists", {
                version: ["This value is already in use"],
            });
        }
        throw error;
    }
});
router.patch("/projects/:projectId/releases/reorder", validate(z.object({ projectId: objectIdParam }), "params"), validate(reorderHistorySchema), async (request, response) => {
    const tenantId = getTenantId(request);
    const { projectId } = getValidated(response, "params");
    await assertOwnedProject(tenantId, projectId);
    const { items } = getValidated(response, "body");
    if (new Set(items.map((item) => item.id)).size !== items.length) {
        throw new ApiError(400, "VALIDATION_ERROR", "Release IDs must be unique", {
            items: ["Do not include the same release more than once"],
        });
    }
    const ids = items.map((item) => new Types.ObjectId(item.id));
    const count = await ProjectReleaseModel.countDocuments({ tenantId, projectId, _id: { $in: ids } });
    if (count !== items.length) {
        throw new ApiError(404, "NOT_FOUND", "One or more releases were not found");
    }
    await Promise.all(items.map((item) => ProjectReleaseModel.updateOne({ _id: item.id, tenantId, projectId }, { $set: { sortOrder: item.sortOrder } })));
    const releases = await ProjectReleaseModel.find({ tenantId, projectId })
        .sort({ sortOrder: 1, releaseDate: -1 });
    ok(response, releases.map(projectReleaseOwnerDto));
});
router.delete("/projects/:projectId/releases/:releaseId", validate(z.object({ projectId: objectIdParam, releaseId: objectIdParam }), "params"), async (request, response) => {
    const tenantId = getTenantId(request);
    const { projectId, releaseId } = getValidated(response, "params");
    await assertOwnedProject(tenantId, projectId);
    const result = await ProjectReleaseModel.deleteOne({ _id: releaseId, tenantId, projectId });
    if (result.deletedCount === 0) {
        throw new ApiError(404, "NOT_FOUND", "Release not found");
    }
    ok(response, { deleted: true });
});
router.get("/badges/definitions", async (request, response) => {
    const tenantId = getTenantId(request);
    const definitions = await BadgeDefinitionModel.find({ tenantId }).sort({ createdAt: -1 });
    ok(response, definitions.map(badgeDefinitionOwnerDto));
});
router.post("/badges/definitions", validate(badgeDefinitionInputSchema), async (request, response) => {
    const tenantId = getTenantId(request);
    const input = getValidated(response, "body");
    try {
        const definition = await BadgeDefinitionModel.create({ tenantId, ...input });
        response.status(201);
        ok(response, badgeDefinitionOwnerDto(definition));
    }
    catch (error) {
        if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
            throw new ApiError(409, "CONFLICT", "A badge definition with that slug already exists", {
                slug: ["This value is already in use"],
            });
        }
        throw error;
    }
});
router.patch("/badges/definitions/:definitionId", validate(z.object({ definitionId: objectIdParam }), "params"), validate(badgeDefinitionUpdateSchema), async (request, response) => {
    const tenantId = getTenantId(request);
    const { definitionId } = getValidated(response, "params");
    const input = getValidated(response, "body");
    try {
        const definition = await BadgeDefinitionModel.findOneAndUpdate({ _id: definitionId, tenantId }, { $set: input }, { new: true, runValidators: true });
        if (!definition) {
            throw new ApiError(404, "NOT_FOUND", "Badge definition not found");
        }
        ok(response, badgeDefinitionOwnerDto(definition));
    }
    catch (error) {
        if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
            throw new ApiError(409, "CONFLICT", "A badge definition with that slug already exists", {
                slug: ["This value is already in use"],
            });
        }
        throw error;
    }
});
router.get("/badges", async (request, response) => {
    const tenantId = getTenantId(request);
    const awards = await BadgeAwardModel.find({ tenantId }).sort({ earnedAt: -1, createdAt: -1 });
    ok(response, awards.map(badgeAwardOwnerDto));
});
router.post("/badges", validate(badgeAwardInputSchema), async (request, response) => {
    const tenantId = getTenantId(request);
    const input = getValidated(response, "body");
    const definition = await BadgeDefinitionModel.findOne({
        _id: input.definitionId,
        tenantId,
        archived: false,
    });
    if (!definition) {
        throw new ApiError(404, "NOT_FOUND", "Badge definition not found");
    }
    const award = await BadgeAwardModel.create({
        tenantId,
        definitionId: definition._id,
        publicId: randomBytes(24).toString("base64url"),
        title: definition.title,
        criteria: definition.criteria,
        earnedAt: input.earnedAt ?? new Date(),
        evidenceUrl: input.evidenceUrl,
        verificationStatus: input.evidenceUrl ? "evidence_provided" : "owner_entered",
    });
    response.status(201);
    ok(response, badgeAwardOwnerDto(award));
});
router.delete("/badges/:awardId", validate(z.object({ awardId: objectIdParam }), "params"), validate(badgeRevokeSchema), async (request, response) => {
    const tenantId = getTenantId(request);
    const userId = request.authContext?.user._id;
    const { awardId } = getValidated(response, "params");
    const { reason } = getValidated(response, "body");
    const award = await BadgeAwardModel.findOneAndUpdate({ _id: awardId, tenantId, revokedAt: { $exists: false } }, {
        $set: {
            revokedAt: new Date(),
            revocationReason: reason,
            ...(userId ? { revokedByUserId: userId } : {}),
        },
    }, { new: true });
    if (!award) {
        throw new ApiError(404, "NOT_FOUND", "Badge award not found");
    }
    ok(response, badgeAwardOwnerDto(award));
});
router.get("/messages", validate(resourceListQuerySchema, "query"), async (request, response) => {
    const tenantId = getTenantId(request);
    const query = getValidated(response, "query");
    const filter = {};
    if (query.status) {
        if (!["new", "read", "archived"].includes(query.status)) {
            throw new ApiError(400, "VALIDATION_ERROR", "Invalid status filter", {
                status: ["Allowed values: new, read, archived"],
            });
        }
        filter.status = query.status;
    }
    if (query.q) {
        const escaped = query.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const expression = new RegExp(escaped, "i");
        filter.$or = [
            { name: expression },
            { email: expression },
            { subject: expression },
            { message: expression },
        ];
    }
    const [messages, total] = await Promise.all([
        ContactMessageModel.find({ ...filter, tenantId })
            .sort({ createdAt: -1 })
            .skip((query.page - 1) * query.limit)
            .limit(query.limit),
        ContactMessageModel.countDocuments({ ...filter, tenantId }),
    ]);
    ok(response, messages.map(contactMessageOwnerDto), {
        page: query.page,
        limit: query.limit,
        total,
        pages: Math.ceil(total / query.limit),
    });
});
router.patch("/messages/:id", validate(resourceIdParamsSchema, "params"), validate(contactMessageStatusSchema), async (request, response) => {
    const tenantId = getTenantId(request);
    const { id } = getValidated(response, "params");
    const { status } = getValidated(response, "body");
    const message = await ContactMessageModel.findOneAndUpdate({ _id: id, tenantId }, { $set: { status } }, { new: true, runValidators: true });
    if (!message) {
        throw new ApiError(404, "NOT_FOUND", "Message not found");
    }
    ok(response, contactMessageOwnerDto(message));
});
router.delete("/messages/:id", validate(resourceIdParamsSchema, "params"), async (request, response) => {
    const tenantId = getTenantId(request);
    const { id } = getValidated(response, "params");
    const result = await ContactMessageModel.deleteOne({ _id: id, tenantId });
    if (result.deletedCount === 0) {
        throw new ApiError(404, "NOT_FOUND", "Message not found");
    }
    ok(response, { deleted: true });
});
export default router;
