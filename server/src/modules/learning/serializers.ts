import type {
  LearningActivityDocument,
  LearningMilestoneDocument,
} from "../../models/learning.js";

export function learningActivityOwnerDto(activity: LearningActivityDocument) {
  return {
    id: activity._id.toString(),
    title: activity.title,
    activityType: activity.activityType,
    startAt: activity.startAt.toISOString(),
    endAt: activity.endAt.toISOString(),
    allDay: activity.allDay,
    timezone: activity.timezone,
    durationMinutes: activity.durationMinutes,
    completed: activity.completed,
    privateNotes: activity.privateNotes ?? null,
    publicSummary: activity.publicSummary ?? null,
    visibility: activity.visibility,
    skillId: activity.skillId?.toString() ?? null,
    createdAt: activity.createdAt.toISOString(),
    updatedAt: activity.updatedAt.toISOString(),
  };
}

export function learningMilestoneOwnerDto(milestone: LearningMilestoneDocument) {
  return {
    id: milestone._id.toString(),
    title: milestone.title,
    provider: milestone.provider ?? null,
    status: milestone.status,
    startedAt: milestone.startedAt?.toISOString() ?? null,
    completedAt: milestone.completedAt?.toISOString() ?? null,
    notes: milestone.notes ?? null,
    publicSummary: milestone.publicSummary ?? null,
    relatedSkillIds: milestone.relatedSkillIds.map((id) => id.toString()),
    achievementId: milestone.achievementId?.toString() ?? null,
    visibility: milestone.visibility,
    createdAt: milestone.createdAt.toISOString(),
    updatedAt: milestone.updatedAt.toISOString(),
  };
}

export function learningActivityPublicDto(activity: LearningActivityDocument) {
  return {
    type: "activity" as const,
    title: activity.title,
    activityType: activity.activityType,
    startAt: activity.startAt.toISOString(),
    endAt: activity.endAt.toISOString(),
    allDay: activity.allDay,
    timezone: activity.timezone,
    durationMinutes: activity.durationMinutes,
    completed: activity.completed,
    publicSummary: activity.publicSummary ?? null,
  };
}

export function learningMilestonePublicDto(milestone: LearningMilestoneDocument) {
  return {
    type: "milestone" as const,
    title: milestone.title,
    provider: milestone.provider ?? null,
    status: milestone.status,
    startedAt: milestone.startedAt?.toISOString() ?? null,
    completedAt: milestone.completedAt?.toISOString() ?? null,
    publicSummary: milestone.publicSummary ?? null,
  };
}
