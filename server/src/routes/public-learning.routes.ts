import { Router } from "express";
import { publicLearningParamsSchema } from "../../../shared/learning.js";
import { LearningActivityModel, LearningMilestoneModel } from "../models/learning.js";
import { ProfileModel } from "../models/portfolio.js";
import { TenantModel } from "../models/tenant.js";
import {
  learningActivityPublicDto,
  learningMilestonePublicDto,
} from "../modules/learning/serializers.js";
import { getValidated, validate } from "../middleware/validate.js";
import { ApiError } from "../utils/api-error.js";
import { ok } from "../utils/response.js";

const router = Router();

router.get(
  "/:slug/learning",
  validate(publicLearningParamsSchema, "params"),
  async (_request, response) => {
    const { slug } = getValidated<{ slug: string }>(response, "params");
    const tenant = await TenantModel.findOne({ slug, status: "active" }).select("_id");
    if (!tenant) {
      throw new ApiError(404, "NOT_FOUND", "Portfolio not found");
    }
    const profile = await ProfileModel.exists({
      tenantId: tenant._id,
      publishState: "published",
    });
    if (!profile) {
      throw new ApiError(404, "NOT_FOUND", "Portfolio not found");
    }
    const [milestones, activities] = await Promise.all([
      LearningMilestoneModel.find({ tenantId: tenant._id, visibility: "public" })
        .sort({ startedAt: -1, createdAt: -1 }),
      LearningActivityModel.find({ tenantId: tenant._id, visibility: "public" })
        .sort({ startAt: -1, _id: 1 }),
    ]);
    ok(response, {
      milestones: milestones.map(learningMilestonePublicDto),
      activities: activities.map(learningActivityPublicDto),
    });
  },
);

router.get(
  "/:slug/learning-milestones",
  validate(publicLearningParamsSchema, "params"),
  async (_request, response) => {
    const { slug } = getValidated<{ slug: string }>(response, "params");
    const tenant = await TenantModel.findOne({ slug, status: "active" }).select("_id");
    if (!tenant) throw new ApiError(404, "NOT_FOUND", "Portfolio not found");
    const profile = await ProfileModel.exists({ tenantId: tenant._id, publishState: "published" });
    if (!profile) throw new ApiError(404, "NOT_FOUND", "Portfolio not found");
    const milestones = await LearningMilestoneModel.find({ tenantId: tenant._id, visibility: "public" })
      .sort({ startedAt: -1, createdAt: -1 });
    ok(response, milestones.map(learningMilestonePublicDto));
  },
);

export default router;
