import { model, Schema, Types, type HydratedDocument } from "mongoose";

export type CareerRole = "frontend" | "backend" | "fullstack" | "custom";
export type RecommendationStatus = "open" | "dismissed" | "snoozed" | "completed";
export interface RecruiterProfile {
  tenantId: Types.ObjectId; summary: string; targetRoles: string[];
  workPreferences: { workModes: Array<"remote" | "hybrid" | "onsite">; employmentTypes: string[]; relocation: boolean; noticePeriod?: string };
  availability: "open" | "passive" | "not_looking"; selectedProjectIds: Types.ObjectId[]; selectedSkillIds: Types.ObjectId[];
  selectedAchievementIds: Types.ObjectId[]; selectedCareerEntryIds: Types.ObjectId[]; allowedResumeIds: Types.ObjectId[];
  contactPhone?: string; contactActions: { email: boolean; linkedinUrl: boolean; phone: boolean };
  visibility: "public" | "unlisted" | "private"; createdAt: Date; updatedAt: Date;
}
export interface CareerAnswer { criterionId: string; level: number; source: "self_reported" | "imported" | "measured"; evidenceRefs: string[]; title: string; weight: number }
export interface CareerAssessment {
  tenantId: Types.ObjectId; targetRole: CareerRole; rubricVersion: string; answers: CareerAnswer[];
  readinessSummary: { score: number; breakdown: Array<{ criterionId: string; title: string; level: number; source: string; weight: number; weightedPoints: number }>; methodology: string }; assessedAt: Date;
}
export interface Recommendation {
  tenantId: Types.ObjectId; ruleKey: string; category: string; reason: string; actionUrl: string; priority: number;
  status: RecommendationStatus; snoozedUntil?: Date; generatedAt: Date;
}
export type RecruiterProfileDocument = HydratedDocument<RecruiterProfile>;
export type CareerAssessmentDocument = HydratedDocument<CareerAssessment>;
export type RecommendationDocument = HydratedDocument<Recommendation>;
const recruiterProfileSchema = new Schema<RecruiterProfile>({
  tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true }, summary: { type: String, default: "", maxlength: 2000 }, targetRoles: { type: [String], default: [] },
  workPreferences: { workModes: { type: [String], enum: ["remote", "hybrid", "onsite"], default: [] }, employmentTypes: { type: [String], default: [] }, relocation: { type: Boolean, default: false }, noticePeriod: { type: String } },
  availability: { type: String, enum: ["open", "passive", "not_looking"], default: "not_looking" },
  selectedProjectIds: [{ type: Schema.Types.ObjectId, ref: "Project" }], selectedSkillIds: [{ type: Schema.Types.ObjectId, ref: "Skill" }], selectedAchievementIds: [{ type: Schema.Types.ObjectId, ref: "Achievement" }], selectedCareerEntryIds: [{ type: Schema.Types.ObjectId, ref: "CareerEntry" }], allowedResumeIds: [{ type: Schema.Types.ObjectId, ref: "Resume" }],
  contactPhone: { type: String, select: false }, contactActions: { email: { type: Boolean, default: false }, linkedinUrl: { type: Boolean, default: false }, phone: { type: Boolean, default: false } },
  visibility: { type: String, enum: ["public", "unlisted", "private"], default: "private" },
}, { timestamps: true });
recruiterProfileSchema.index({ tenantId: 1 }, { unique: true });
const careerAssessmentSchema = new Schema<CareerAssessment>({ tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true }, targetRole: { type: String, enum: ["frontend", "backend", "fullstack", "custom"], required: true }, rubricVersion: { type: String, required: true }, answers: [{ criterionId: String, level: { type: Number, min: 0, max: 3 }, source: { type: String, enum: ["self_reported", "imported", "measured"] }, evidenceRefs: [String], title: String, weight: Number }], readinessSummary: { score: Number, breakdown: [{ criterionId: String, title: String, level: Number, source: String, weight: Number, weightedPoints: Number }], methodology: String }, assessedAt: { type: Date, required: true } }, { timestamps: true });
careerAssessmentSchema.index({ tenantId:  1, assessedAt: -1 });
const recommendationSchema = new Schema<Recommendation>({ tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true }, ruleKey: { type: String, required: true }, category: { type: String, required: true }, reason: { type: String, required: true }, actionUrl: { type: String, required: true }, priority: { type: Number, default: 0 }, status: { type: String, enum: ["open", "dismissed", "snoozed", "completed"], default: "open" }, snoozedUntil: Date, generatedAt: { type: Date, required: true } }, { timestamps: true });
recommendationSchema.index({ tenantId: 1, ruleKey: 1 }, { unique: true });
recommendationSchema.index({ tenantId: 1, status: 1, priority: -1 });
export const RecruiterProfileModel = model<RecruiterProfile>("RecruiterProfile", recruiterProfileSchema);
export const CareerAssessmentModel = model<CareerAssessment>("CareerAssessment", careerAssessmentSchema);
export const RecommendationModel = model<Recommendation>("Recommendation", recommendationSchema);
