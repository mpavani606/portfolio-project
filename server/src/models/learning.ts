import { model, Schema, Types, type HydratedDocument } from "mongoose";
import type { Visibility } from "./portfolio.js";

export type LearningActivityType = "study" | "course" | "practice" | "project" | "reading" | "other";
export type LearningMilestoneStatus = "planned" | "in_progress" | "completed";

export interface LearningActivity {
  tenantId: Types.ObjectId;
  title: string;
  activityType: LearningActivityType;
  startAt: Date;
  endAt: Date;
  allDay: boolean;
  timezone: string;
  durationMinutes: number;
  completed: boolean;
  privateNotes?: string;
  publicSummary?: string;
  visibility: Visibility;
  skillId?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface LearningMilestone {
  tenantId: Types.ObjectId;
  title: string;
  provider?: string;
  status: LearningMilestoneStatus;
  startedAt?: Date;
  completedAt?: Date;
  notes?: string;
  publicSummary?: string;
  relatedSkillIds: Types.ObjectId[];
  achievementId?: Types.ObjectId | null;
  visibility: Visibility;
  createdAt: Date;
  updatedAt: Date;
}

export interface LearningSettings {
  tenantId: Types.ObjectId;
  timezone: string;
  createdAt: Date;
  updatedAt: Date;
}

export type LearningActivityDocument = HydratedDocument<LearningActivity>;
export type LearningMilestoneDocument = HydratedDocument<LearningMilestone>;

const learningActivitySchema = new Schema<LearningActivity>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    activityType: {
      type: String,
      enum: ["study", "course", "practice", "project", "reading", "other"],
      required: true,
    },
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
    allDay: { type: Boolean, default: false, required: true },
    timezone: { type: String, required: true, maxlength: 64 },
    durationMinutes: { type: Number, min: 1, max: 100_800, required: true },
    completed: { type: Boolean, default: false, required: true },
    privateNotes: { type: String, maxlength: 10_000 },
    publicSummary: { type: String, trim: true, maxlength: 2000 },
    visibility: { type: String, enum: ["public", "private"], default: "private", required: true },
    skillId: { type: Schema.Types.ObjectId, ref: "Skill", default: null },
  },
  { timestamps: true },
);
learningActivitySchema.index({ tenantId: 1, startAt: 1 });
learningActivitySchema.index({ tenantId: 1, activityType: 1, startAt: 1 });
learningActivitySchema.index({ tenantId: 1, completed: 1, startAt: 1 });
learningActivitySchema.index({ tenantId: 1, visibility: 1, startAt: 1 });

const learningMilestoneSchema = new Schema<LearningMilestone>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    provider: { type: String, trim: true, maxlength: 160 },
    status: {
      type: String,
      enum: ["planned", "in_progress", "completed"],
      default: "planned",
      required: true,
    },
    startedAt: { type: Date },
    completedAt: { type: Date },
    notes: { type: String, maxlength: 10_000 },
    publicSummary: { type: String, trim: true, maxlength: 2000 },
    relatedSkillIds: { type: [{ type: Schema.Types.ObjectId, ref: "Skill" }], default: [] },
    achievementId: { type: Schema.Types.ObjectId, ref: "Achievement", default: null },
    visibility: { type: String, enum: ["public", "private"], default: "private", required: true },
  },
  { timestamps: true },
);
learningMilestoneSchema.index({ tenantId: 1, status: 1, startedAt: 1 });
learningMilestoneSchema.index({ tenantId: 1, visibility: 1, startedAt: 1 });
learningMilestoneSchema.index({ tenantId: 1, completedAt: 1 });

const learningSettingsSchema = new Schema<LearningSettings>({
  tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
  timezone: { type: String, required: true, maxlength: 64 },
}, { timestamps: true });
learningSettingsSchema.index({ tenantId: 1 }, { unique: true });

export const LearningActivityModel = model<LearningActivity>("LearningActivity", learningActivitySchema);
export const LearningMilestoneModel = model<LearningMilestone>("LearningMilestone", learningMilestoneSchema);
export const LearningSettingsModel = model<LearningSettings>("LearningSettings", learningSettingsSchema);
