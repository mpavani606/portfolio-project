import { model, Schema, Types, type HydratedDocument } from "mongoose";
import {
  codingProviders,
  contributionTypes,
} from "../../../shared/coding-profiles.js";

export type CodingProvider = (typeof codingProviders)[number];
export type CodingProfileSyncStatus = "ok" | "stale" | "error" | "disabled";
export type ContributionType = (typeof contributionTypes)[number];

export interface CodingProfile {
  tenantId: Types.ObjectId;
  provider: CodingProvider;
  username: string;
  profileUrl: string;
  publicStats: Record<string, unknown>;
  statsSource: "api" | "manual";
  lastSyncedAt?: Date;
  syncStatus: CodingProfileSyncStatus;
  visibility: "public" | "private";
  createdAt: Date;
  updatedAt: Date;
}

export interface ContributionRecord {
  tenantId: Types.ObjectId;
  provider: CodingProvider;
  repository: string;
  contributionType: ContributionType;
  title: string;
  url: string;
  role?: string;
  occurredAt: Date;
  sourceAttribution: string;
  sourceVerified: boolean;
  visibility: "public" | "private";
  externalId?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface IntegrationSync {
  tenantId: Types.ObjectId;
  provider: CodingProvider;
  status: CodingProfileSyncStatus;
  lastSyncedAt?: Date;
  nextSyncAt?: Date;
  safeErrorCode?: string;
  cachedPayload?: Record<string, unknown>;
  cacheExpiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type CodingProfileDocument = HydratedDocument<CodingProfile>;
export type ContributionRecordDocument = HydratedDocument<ContributionRecord>;
export type IntegrationSyncDocument = HydratedDocument<IntegrationSync>;

const codingProfileSchema = new Schema<CodingProfile>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    provider: { type: String, enum: codingProviders, required: true },
    username: { type: String, required: true, trim: true, maxlength: 100 },
    profileUrl: { type: String, required: true },
    publicStats: { type: Schema.Types.Mixed, default: {} },
    statsSource: { type: String, enum: ["api", "manual"], default: "manual", required: true },
    lastSyncedAt: { type: Date },
    syncStatus: { type: String, enum: ["ok", "stale", "error", "disabled"], default: "disabled", required: true },
    visibility: { type: String, enum: ["public", "private"], default: "public", required: true },
  },
  { timestamps: true },
);
codingProfileSchema.index({ tenantId:  1, provider: 1 }, { unique: true });
codingProfileSchema.index({ tenantId: 1, visibility: 1, provider: 1 });

const contributionRecordSchema = new Schema<ContributionRecord>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    provider: { type: String, enum: codingProviders, required: true },
    repository: { type: String, required: true, trim: true, maxlength: 200 },
    contributionType: { type: String, enum: contributionTypes, required: true },
    title: { type: String, required: true, trim: true, maxlength: 300 },
    url: { type: String, required: true },
    role: { type: String, trim: true, maxlength: 100 },
    occurredAt: { type: Date, required: true },
    sourceAttribution: { type: String, required: true, default: "owner_entered", maxlength: 100 },
    sourceVerified: { type: Boolean, required: true, default: false },
    visibility: { type: String, enum: ["public", "private"], default: "private", required: true },
    externalId: { type: String },
  },
  { timestamps: true },
);
contributionRecordSchema.index({ tenantId: 1, occurredAt: -1 });
contributionRecordSchema.index({ tenantId: 1, visibility: 1, occurredAt: -1 });
contributionRecordSchema.index(
  { tenantId: 1, provider: 1, externalId: 1 },
  { unique: true, partialFilterExpression: { externalId: { $type: "string" } } },
);

const integrationSyncSchema = new Schema<IntegrationSync>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    provider: { type: String, enum: codingProviders, required: true },
    status: { type: String, enum: ["ok", "stale", "error", "disabled"], required: true },
    lastSyncedAt: { type: Date },
    nextSyncAt: { type: Date },
    safeErrorCode: { type: String, maxlength: 80 },
    cachedPayload: { type: Schema.Types.Mixed },
    cacheExpiresAt: { type: Date },
  },
  { timestamps: true },
);
integrationSyncSchema.index({ tenantId: 1, provider: 1 }, { unique: true });
integrationSyncSchema.index({ cacheExpiresAt: 1 }, { expireAfterSeconds: 0 });

export const CodingProfileModel = model<CodingProfile>("CodingProfile", codingProfileSchema);
export const ContributionRecordModel = model<ContributionRecord>(
  "ContributionRecord",
  contributionRecordSchema,
);
export const IntegrationSyncModel = model<IntegrationSync>("IntegrationSync", integrationSyncSchema);
