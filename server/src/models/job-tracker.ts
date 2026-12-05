import { model, Schema, Types, type HydratedDocument } from "mongoose";

export const JOB_APPLICATION_STATUSES = ["saved", "preparing", "applied", "screening", "interviewing", "assessment", "offer", "rejected", "withdrawn"] as const;
export type JobApplicationStatus = typeof JOB_APPLICATION_STATUSES[number];
export interface JobApplication { tenantId: Types.ObjectId; company: string; roleTitle: string; jobUrl?: string; source: "linkedin" | "company_site" | "referral" | "job_board" | "other"; location?: string; workMode?: "remote" | "hybrid" | "onsite"; appliedAt?: Date; status: JobApplicationStatus; priority: "low" | "medium" | "high"; contactName?: string; contactEmail?: string; followUpAt?: Date; privateNotes?: string; archivedAt?: Date; }
export interface ApplicationStatusEvent { tenantId: Types.ObjectId; applicationId: Types.ObjectId; from: JobApplicationStatus; to: JobApplicationStatus; at: Date; }
export interface Interview { tenantId: Types.ObjectId; applicationId: Types.ObjectId; round: string; format: "phone" | "video" | "onsite" | "assessment" | "other"; scheduledAt: Date; timezone: string; interviewer?: string; preparation: Array<{ text: string; done: boolean }>; privateNotes?: string; outcome: "pending" | "passed" | "failed" | "cancelled"; followUpAt?: Date; }
export interface Offer { tenantId: Types.ObjectId; applicationId: Types.ObjectId; offerDate: Date; deadline?: Date; privateCompensation?: { amount?: number; currency?: string; notes?: string }; decision: "pending" | "negotiating" | "accepted" | "declined"; notes?: string; }
export interface Reminder { tenantId: Types.ObjectId; applicationId: Types.ObjectId; kind: "follow_up" | "interview" | "offer_deadline"; remindAt: Date; dedupeKey: string; }
const options = { timestamps: true } as const;
const jobSchema = new Schema<JobApplication>({ tenantId: { type: Schema.Types.ObjectId, required: true, index: true }, company: { type: String, required: true, trim: true, maxlength: 160 }, roleTitle: { type: String, required: true, trim: true, maxlength: 160 }, jobUrl: String, source: { type: String, enum: ["linkedin", "company_site", "referral", "job_board", "other"], required: true }, location: String, workMode: { type: String, enum: ["remote", "hybrid", "onsite"] }, appliedAt: Date, status: { type: String, enum: JOB_APPLICATION_STATUSES, default: "saved", required: true }, priority: { type: String, enum: ["low", "medium", "high"], default: "medium" }, contactName: String, contactEmail: String, followUpAt: Date, privateNotes: { type: String, maxlength: 10000 }, archivedAt: Date }, options);
jobSchema.index({ tenantId: 1, status: 1, updatedAt: -1 });
jobSchema.index({ tenantId: 1, archivedAt: 1, appliedAt: -1 });
const eventSchema = new Schema<ApplicationStatusEvent>({ tenantId: { type: Schema.Types.ObjectId, required: true }, applicationId: { type: Schema.Types.ObjectId, required: true }, from: { type: String, enum: JOB_APPLICATION_STATUSES, required: true }, to: { type: String, enum: JOB_APPLICATION_STATUSES, required: true }, at: { type: Date, required: true, default: Date.now } }, options);
eventSchema.index({ tenantId: 1, applicationId: 1, at: -1 });
const interviewSchema = new Schema<Interview>({ tenantId: { type: Schema.Types.ObjectId, required: true }, applicationId: { type: Schema.Types.ObjectId, required: true }, round: { type: String, required: true, maxlength: 120 }, format: { type: String, enum: ["phone", "video", "onsite", "assessment", "other"], required: true }, scheduledAt: { type: Date, required: true }, timezone: { type: String, required: true }, interviewer: String, preparation: { type: [{ text: { type: String, required: true, maxlength: 500 }, done: { type: Boolean, default: false } }], default: [] }, privateNotes: { type: String, maxlength: 10000 }, outcome: { type: String, enum: ["pending", "passed", "failed", "cancelled"], default: "pending" }, followUpAt: Date }, options);
interviewSchema.index({ tenantId: 1, applicationId: 1, scheduledAt: 1 });
const offerSchema = new Schema<Offer>({ tenantId: { type: Schema.Types.ObjectId, required: true }, applicationId: { type: Schema.Types.ObjectId, required: true }, offerDate: { type: Date, required: true }, deadline: Date, privateCompensation: { amount: Number, currency: String, notes: String }, decision: { type: String, enum: ["pending", "negotiating", "accepted", "declined"], default: "pending" }, notes: { type: String, maxlength: 10000 } }, options);
offerSchema.index({ tenantId: 1, applicationId: 1, offerDate: -1 });
const reminderSchema = new Schema<Reminder>({ tenantId: { type: Schema.Types.ObjectId, required: true }, applicationId: { type: Schema.Types.ObjectId, required: true }, kind: { type: String, enum: ["follow_up", "interview", "offer_deadline"], required: true }, remindAt: { type: Date, required: true }, dedupeKey: { type: String, required: true } }, options);
reminderSchema.index({ tenantId: 1, dedupeKey: 1 }, { unique: true });
reminderSchema.index({ tenantId: 1, remindAt: 1 });
export const JobApplicationModel = model<JobApplication>("JobApplication", jobSchema);
export const ApplicationStatusEventModel = model<ApplicationStatusEvent>("ApplicationStatusEvent", eventSchema);
export const InterviewModel = model<Interview>("Interview", interviewSchema);
export const OfferModel = model<Offer>("JobOffer", offerSchema);
export const ReminderModel = model<Reminder>("JobReminder", reminderSchema);
export type JobApplicationDocument = HydratedDocument<JobApplication>;
