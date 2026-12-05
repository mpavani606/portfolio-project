import { model, Schema, Types, type HydratedDocument } from "mongoose";

export type ResumeType = "general" | "frontend" | "backend" | "fullstack" | "other";
export type ResumeVisibility = "public" | "private";
export interface Resume {
  tenantId: Types.ObjectId;
  label: string;
  type: ResumeType;
  storageKey: string;
  originalName: string;
  sizeBytes: number;
  mime: "application/pdf";
  sha256: string;
  version: number;
  isActive: boolean;
  visibility: ResumeVisibility;
  createdAt: Date;
  updatedAt: Date;
}

export type ArticleStatus = "draft" | "scheduled" | "published" | "archived";
export interface Article {
  tenantId: Types.ObjectId;
  title: string;
  slug: string;
  excerpt?: string;
  bodyMarkdown: string;
  tags: string[];
  status: ArticleStatus;
  scheduledAt?: Date;
  publishedAt?: Date;
  readingTimeMinutes: number;
  seo: { title?: string; description?: string; ogImage?: string };
  coverAsset?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

export type PermissionStatus = "requested" | "granted" | "declined" | "withdrawn";
export interface Testimonial {
  tenantId: Types.ObjectId;
  authorName: string;
  role?: string;
  company?: string;
  quote: string;
  date?: Date;
  permissionStatus: PermissionStatus;
  permissionNote?: string;
  evidenceUrl?: string;
  visibility: "public" | "private";
  createdAt: Date;
  updatedAt: Date;
}

export type GuestbookModerationStatus = "pending" | "approved" | "rejected" | "hidden";
export interface GuestbookEntry {
  tenantId: Types.ObjectId;
  name: string;
  website?: string;
  message: string;
  moderationStatus: GuestbookModerationStatus;
  ipHash: string;
  reportCount: number;
  moderatedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type ResumeDocument = HydratedDocument<Resume>;
export type ArticleDocument = HydratedDocument<Article>;
export type TestimonialDocument = HydratedDocument<Testimonial>;
export type GuestbookEntryDocument = HydratedDocument<GuestbookEntry>;

const resumeSchema = new Schema<Resume>({
  tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
  label: { type: String, required: true, trim: true, maxlength: 120 },
  type: { type: String, enum: ["general", "frontend", "backend", "fullstack", "other"], required: true },
  storageKey: { type: String, required: true, unique: true },
  originalName: { type: String, required: true, maxlength: 255 },
  sizeBytes: { type: Number, required: true, min: 1, max: 5 * 1024 * 1024 },
  mime: { type: String, enum: ["application/pdf"], required: true },
  sha256: { type: String, required: true, match: /^[a-f\d]{64}$/ },
  version: { type: Number, required: true, min: 1, default: 1 },
  isActive: { type: Boolean, required: true, default: false },
  visibility: { type: String, enum: ["public", "private"], required: true, default: "private" },
}, { timestamps: true });
resumeSchema.index({ tenantId: 1, isActive: 1 }, { unique: true, partialFilterExpression: { isActive: true } });
resumeSchema.index({ tenantId: 1, createdAt: -1 });

const articleSchema = new Schema<Article>({
  tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
  title: { type: String, required: true, trim: true, maxlength: 200 },
  slug: { type: String, required: true, lowercase: true, trim: true, maxlength: 120, match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/ },
  excerpt: { type: String, trim: true, maxlength: 500 },
  bodyMarkdown: { type: String, required: true, maxlength: 100_000 },
  tags: { type: [String], default: [] },
  status: { type: String, enum: ["draft", "scheduled", "published", "archived"], required: true, default: "draft" },
  scheduledAt: { type: Date },
  publishedAt: { type: Date },
  readingTimeMinutes: { type: Number, required: true, min: 1 },
  seo: {
    title: { type: String, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 500 },
    ogImage: { type: String },
  },
  coverAsset: { type: Schema.Types.ObjectId, ref: "Asset", default: null },
}, { timestamps: true });
articleSchema.index({ tenantId: 1, slug: 1 }, { unique: true });
articleSchema.index({ tenantId: 1, status: 1, publishedAt: -1 });
articleSchema.index({ tenantId: 1, status: 1, scheduledAt: 1 });

const testimonialSchema = new Schema<Testimonial>({
  tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
  authorName: { type: String, required: true, trim: true, maxlength: 120 },
  role: { type: String, trim: true, maxlength: 120 },
  company: { type: String, trim: true, maxlength: 120 },
  quote: { type: String, required: true, trim: true, maxlength: 5000 },
  date: { type: Date },
  permissionStatus: { type: String, enum: ["requested", "granted", "declined", "withdrawn"], required: true, default: "requested" },
  permissionNote: { type: String, maxlength: 2000 },
  evidenceUrl: { type: String },
  visibility: { type: String, enum: ["public", "private"], required: true, default: "private" },
}, { timestamps: true });
testimonialSchema.index({ tenantId: 1, permissionStatus: 1, visibility: 1, date: -1 });

const guestbookSchema = new Schema<GuestbookEntry>({
  tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  website: { type: String, trim: true, maxlength: 500 },
  message: { type: String, required: true, trim: true, maxlength: 500 },
  moderationStatus: { type: String, enum: ["pending", "approved", "rejected", "hidden"], required: true, default: "pending" },
  ipHash: { type: String, required: true, select: false },
  reportCount: { type: Number, required: true, min: 0, default: 0 },
  moderatedAt: { type: Date },
}, { timestamps: true });
guestbookSchema.index({ tenantId: 1, moderationStatus: 1, createdAt: -1 });
guestbookSchema.index({ tenantId: 1, ipHash: 1, createdAt: -1 });

export const ResumeModel = model<Resume>("Resume", resumeSchema);
export const ArticleModel = model<Article>("Article", articleSchema);
export const TestimonialModel = model<Testimonial>("Testimonial", testimonialSchema);
export const GuestbookEntryModel = model<GuestbookEntry>("GuestbookEntry", guestbookSchema);
