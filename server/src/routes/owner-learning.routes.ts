import { Router } from "express";
import { Types } from "mongoose";
import {
  learningActivityInputSchema,
  learningActivityListQuerySchema,
  learningActivityUpdateSchema,
  learningCalendarQuerySchema,
  learningMilestoneInputSchema,
  learningMilestoneUpdateSchema,
  learningResourceIdParamsSchema,
  learningTimeZoneUpdateSchema,
  skillLearningStatusSchema,
  type LearningActivityInput,
  type LearningActivityListQuery,
  type LearningActivityUpdate,
  type LearningCalendarQuery,
  type LearningMilestoneInput,
  type LearningMilestoneUpdate,
  type LearningTimeZoneUpdate,
  type SkillLearningStatusInput,
} from "../../../shared/learning.js";
import { AchievementModel, SkillModel } from "../models/portfolio.js";
import {
  LearningActivityModel,
  LearningMilestoneModel,
  LearningSettingsModel,
} from "../models/learning.js";
import {
  learningActivityOwnerDto,
  learningMilestoneOwnerDto,
} from "../modules/learning/serializers.js";
import {
  calendarUtcRange,
  isValidAllDayRange,
  localDateInTimeZone,
  utcDateString,
} from "../modules/learning/time.js";
import { getValidated, validate } from "../middleware/validate.js";
import { ApiError } from "../utils/api-error.js";
import { getTenantId } from "../utils/request-context.js";
import { ok } from "../utils/response.js";

const router = Router();

router.get("/learning-timezone", async (request, response) => {
  const settings = await LearningSettingsModel.findOne({ tenantId: getTenantId(request) });
  ok(response, { timezone: settings?.timezone ?? "UTC" });
});

router.put("/learning-timezone", validate(learningTimeZoneUpdateSchema), async (request, response) => {
  const tenantId = getTenantId(request);
  const input = getValidated<LearningTimeZoneUpdate>(response, "body");
  const settings = await LearningSettingsModel.findOneAndUpdate(
    { tenantId },
    { $set: { timezone: input.timezone } },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
  ok(response, { timezone: settings.timezone, updatedAt: settings.updatedAt.toISOString() });
});

function assertActivityRange(
  startAt: Date,
  endAt: Date,
  allDay: boolean,
  timeZone: string,
): void {
  if (endAt <= startAt) {
    throw new ApiError(400, "VALIDATION_ERROR", "End time must be after start time", {
      endAt: ["End time must be after start time"],
    });
  }
  if (allDay && !isValidAllDayRange(startAt, endAt, timeZone)) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "All-day events must start and end at midnight in their timezone",
      { startAt: ["Use timezone-local midnight boundaries for all-day events"] },
    );
  }
}

async function assertTenantSkills(
  tenantId: Types.ObjectId,
  skillIds: Array<string | null | undefined>,
  field: string,
): Promise<void> {
  const ids = [...new Set(skillIds.filter((id): id is string => id !== null && id !== undefined))];
  if (ids.length === 0) {
    return;
  }
  const count = await SkillModel.countDocuments({
    tenantId,
    _id: { $in: ids.map((id) => new Types.ObjectId(id)) },
  });
  if (count !== ids.length) {
    throw new ApiError(400, "VALIDATION_ERROR", "Skills must belong to this workspace", {
      [field]: ["One or more skills are invalid for this workspace"],
    });
  }
}

async function assertTenantAchievement(
  tenantId: Types.ObjectId,
  achievementId: string | null | undefined,
): Promise<void> {
  if (achievementId == null) {
    return;
  }
  if (!(await AchievementModel.exists({ _id: achievementId, tenantId }))) {
    throw new ApiError(400, "VALIDATION_ERROR", "Achievement must belong to this workspace", {
      achievementId: ["Achievement is invalid for this workspace"],
    });
  }
}

router.get(
  "/learning-activities",
  validate(learningActivityListQuerySchema, "query"),
  async (request, response) => {
    const tenantId = getTenantId(request);
    const query = getValidated<LearningActivityListQuery>(response, "query");
    const filter: Record<string, unknown> = { tenantId };
    if (query.from || query.to) {
      const startAt: Record<string, Date> = {};
      if (query.from) {
        startAt.$gte = query.from;
      }
      if (query.to) {
        startAt.$lt = query.to;
      }
      filter.startAt = startAt;
    }
    if (query.type) {
      filter.activityType = query.type;
    }
    if (query.completed !== undefined) {
      filter.completed = query.completed;
    }
    const activities = await LearningActivityModel.find(filter).sort({ startAt: -1, _id: 1 });
    ok(response, activities.map(learningActivityOwnerDto));
  },
);

router.post(
  "/learning-activities",
  validate(learningActivityInputSchema),
  async (request, response) => {
    const tenantId = getTenantId(request);
    const input = getValidated<LearningActivityInput>(response, "body");
    assertActivityRange(input.startAt, input.endAt, input.allDay, input.timezone);
    await assertTenantSkills(tenantId, [input.skillId], "skillId");
    const activity = await LearningActivityModel.create({
      ...input,
      tenantId,
      durationMinutes: input.durationMinutes
        ?? Math.max(1, Math.round((input.endAt.getTime() - input.startAt.getTime()) / 60_000)),
      skillId: input.skillId ? new Types.ObjectId(input.skillId) : null,
    });
    response.status(201);
    ok(response, learningActivityOwnerDto(activity));
  },
);

router.get(
  "/learning-activities/:id",
  validate(learningResourceIdParamsSchema, "params"),
  async (request, response) => {
    const tenantId = getTenantId(request);
    const { id } = getValidated<{ id: string }>(response, "params");
    const activity = await LearningActivityModel.findOne({ _id: id, tenantId });
    if (!activity) {
      throw new ApiError(404, "NOT_FOUND", "Learning activity not found");
    }
    ok(response, learningActivityOwnerDto(activity));
  },
);

router.patch(
  "/learning-activities/:id",
  validate(learningResourceIdParamsSchema, "params"),
  validate(learningActivityUpdateSchema),
  async (request, response) => {
    const tenantId = getTenantId(request);
    const { id } = getValidated<{ id: string }>(response, "params");
    const input = getValidated<LearningActivityUpdate>(response, "body");
    const current = await LearningActivityModel.findOne({ _id: id, tenantId });
    if (!current) {
      throw new ApiError(404, "NOT_FOUND", "Learning activity not found");
    }
    await assertTenantSkills(tenantId, [input.skillId], "skillId");
    const startAt = input.startAt ?? current.startAt;
    const endAt = input.endAt ?? current.endAt;
    const allDay = input.allDay ?? current.allDay;
    const timeZone = input.timezone ?? current.timezone;
    assertActivityRange(startAt, endAt, allDay, timeZone);
    const durationMinutes = input.durationMinutes
      ?? (input.startAt !== undefined || input.endAt !== undefined
        ? Math.max(1, Math.round((endAt.getTime() - startAt.getTime()) / 60_000))
        : current.durationMinutes);
    const update: Record<string, unknown> = { ...input, durationMinutes };
    if (input.skillId !== undefined) {
      update.skillId = input.skillId === null ? null : new Types.ObjectId(input.skillId);
    }
    const updated = await LearningActivityModel.findOneAndUpdate(
      { _id: id, tenantId },
      { $set: update },
      { new: true, runValidators: true },
    );
    if (!updated) {
      throw new ApiError(404, "NOT_FOUND", "Learning activity not found");
    }
    ok(response, learningActivityOwnerDto(updated));
  },
);

router.delete(
  "/learning-activities/:id",
  validate(learningResourceIdParamsSchema, "params"),
  async (request, response) => {
    const tenantId = getTenantId(request);
    const { id } = getValidated<{ id: string }>(response, "params");
    const deleted = await LearningActivityModel.deleteOne({ _id: id, tenantId });
    if (deleted.deletedCount === 0) {
      throw new ApiError(404, "NOT_FOUND", "Learning activity not found");
    }
    ok(response, { deleted: true });
  },
);

router.get(
  "/learning-milestones",
  async (request, response) => {
    const tenantId = getTenantId(request);
    const milestones = await LearningMilestoneModel.find({ tenantId })
      .sort({ startedAt: -1, createdAt: -1 });
    ok(response, milestones.map(learningMilestoneOwnerDto));
  },
);

router.post(
  "/learning-milestones",
  validate(learningMilestoneInputSchema),
  async (request, response) => {
    const tenantId = getTenantId(request);
    const input = getValidated<LearningMilestoneInput>(response, "body");
    await assertTenantSkills(tenantId, input.relatedSkillIds, "relatedSkillIds");
    await assertTenantAchievement(tenantId, input.achievementId);
    const milestone = await LearningMilestoneModel.create({
      ...input,
      tenantId,
      relatedSkillIds: input.relatedSkillIds.map((id) => new Types.ObjectId(id)),
      achievementId: input.achievementId ? new Types.ObjectId(input.achievementId) : null,
    });
    response.status(201);
    ok(response, learningMilestoneOwnerDto(milestone));
  },
);

router.get(
  "/learning-milestones/:id",
  validate(learningResourceIdParamsSchema, "params"),
  async (request, response) => {
    const tenantId = getTenantId(request);
    const { id } = getValidated<{ id: string }>(response, "params");
    const milestone = await LearningMilestoneModel.findOne({ _id: id, tenantId });
    if (!milestone) {
      throw new ApiError(404, "NOT_FOUND", "Learning milestone not found");
    }
    ok(response, learningMilestoneOwnerDto(milestone));
  },
);

router.patch(
  "/learning-milestones/:id",
  validate(learningResourceIdParamsSchema, "params"),
  validate(learningMilestoneUpdateSchema),
  async (request, response) => {
    const tenantId = getTenantId(request);
    const { id } = getValidated<{ id: string }>(response, "params");
    const input = getValidated<LearningMilestoneUpdate>(response, "body");
    const current = await LearningMilestoneModel.findOne({ _id: id, tenantId });
    if (!current) {
      throw new ApiError(404, "NOT_FOUND", "Learning milestone not found");
    }
    const skillIds = input.relatedSkillIds
      ?? current.relatedSkillIds.map((skillId) => skillId.toString());
    await assertTenantSkills(tenantId, skillIds, "relatedSkillIds");
    await assertTenantAchievement(
      tenantId,
      input.achievementId === undefined ? current.achievementId?.toString() : input.achievementId,
    );
    const startedAt = input.startedAt ?? current.startedAt;
    const completedAt = input.completedAt ?? current.completedAt;
    if (startedAt && completedAt && completedAt < startedAt) {
      throw new ApiError(400, "VALIDATION_ERROR", "Completion time cannot precede start time", {
        completedAt: ["Completion time cannot precede start time"],
      });
    }
    const update: Record<string, unknown> = { ...input };
    if (input.relatedSkillIds !== undefined) {
      update.relatedSkillIds = input.relatedSkillIds.map((skillId) => new Types.ObjectId(skillId));
    }
    if (input.achievementId !== undefined) {
      update.achievementId = input.achievementId === null
        ? null
        : new Types.ObjectId(input.achievementId);
    }
    const updated = await LearningMilestoneModel.findOneAndUpdate(
      { _id: id, tenantId },
      { $set: update },
      { new: true, runValidators: true },
    );
    if (!updated) {
      throw new ApiError(404, "NOT_FOUND", "Learning milestone not found");
    }
    ok(response, learningMilestoneOwnerDto(updated));
  },
);

router.delete(
  "/learning-milestones/:id",
  validate(learningResourceIdParamsSchema, "params"),
  async (request, response) => {
    const tenantId = getTenantId(request);
    const { id } = getValidated<{ id: string }>(response, "params");
    const deleted = await LearningMilestoneModel.deleteOne({ _id: id, tenantId });
    if (deleted.deletedCount === 0) {
      throw new ApiError(404, "NOT_FOUND", "Learning milestone not found");
    }
    ok(response, { deleted: true });
  },
);

router.get(
  "/learning-calendar",
  validate(learningCalendarQuerySchema, "query"),
  async (request, response) => {
    const tenantId = getTenantId(request);
    const { month, tz: requestedTimezone } = getValidated<LearningCalendarQuery>(response, "query");
    const settings = requestedTimezone ? null : await LearningSettingsModel.findOne({ tenantId }).select("timezone");
    const tz = requestedTimezone ?? settings?.timezone ?? "UTC";
    const { start, end, dayCount } = calendarUtcRange(month);
    const activityFilter = { tenantId, startAt: { $gte: start, $lt: end } };
    const milestoneFilter = {
      tenantId,
      $or: [
        { startedAt: { $gte: start, $lt: end } },
        { completedAt: { $gte: start, $lt: end } },
      ],
    };
    const [activities, milestones] = await Promise.all([
      LearningActivityModel.find(activityFilter).sort({ startAt: 1 }),
      LearningMilestoneModel.find(milestoneFilter).sort({ startedAt: 1 }),
    ]);

    const days = new Map<string, Array<Record<string, unknown>>>();
    const year = Number(month.slice(0, 4));
    const monthNumber = Number(month.slice(5, 7));
    for (let day = 1; day <= dayCount; day += 1) {
      days.set(utcDateString(year, monthNumber, day), []);
    }
    const addEvent = (date: string, event: Record<string, unknown>): void => {
      const dayEvents = days.get(date);
      if (dayEvents) {
        dayEvents.push(event);
      }
    };
    for (const activity of activities) {
      const timeZone = activity.allDay ? activity.timezone : tz;
      const date = localDateInTimeZone(activity.startAt, timeZone);
      addEvent(date, { type: "activity", ...learningActivityOwnerDto(activity) });
    }
    for (const milestone of milestones) {
      const eventDate = milestone.completedAt ?? milestone.startedAt;
      if (eventDate) {
        const date = localDateInTimeZone(eventDate, tz);
        addEvent(date, { type: "milestone", ...learningMilestoneOwnerDto(milestone) });
      }
    }
    ok(response, {
      month,
      timezone: tz,
      days: [...days].map(([date, events]) => ({ date, events })),
    });
  },
);

router.patch(
  "/skills/:id/status",
  validate(learningResourceIdParamsSchema, "params"),
  validate(skillLearningStatusSchema),
  async (request, response) => {
    const tenantId = getTenantId(request);
    const { id } = getValidated<{ id: string }>(response, "params");
    const input = getValidated<SkillLearningStatusInput>(response, "body");
    const skill = await SkillModel.findOneAndUpdate(
      { _id: id, tenantId },
      { $set: input },
      { new: true, runValidators: true },
    );
    if (!skill) {
      throw new ApiError(404, "NOT_FOUND", "Skill not found");
    }
    ok(response, {
      id: skill._id.toString(),
      name: skill.name,
      status: skill.status,
      lastPracticedAt: skill.lastPracticedAt?.toISOString() ?? null,
      reviewAfterDays: skill.reviewAfterDays ?? null,
    });
  },
);

export default router;
