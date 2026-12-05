import { model, Schema } from "mongoose";
const tenantFields = {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    publishState: {
        type: String,
        enum: ["draft", "published"],
        default: "draft",
        required: true,
    },
};
const profileSchema = new Schema({
    ...tenantFields,
    fullName: { type: String, required: true, trim: true, maxlength: 120 },
    headline: { type: String, trim: true, maxlength: 200 },
    bio: { type: String, maxlength: 20_000 },
    location: { type: String, trim: true, maxlength: 160 },
    avatarAsset: { type: Schema.Types.ObjectId, ref: "Asset", default: null },
    socialLinks: {
        type: [{ label: { type: String, required: true }, url: { type: String, required: true } }],
        default: [],
    },
    contactEmail: { type: String, lowercase: true, trim: true, maxlength: 254 },
    publicFields: {
        email: { type: Boolean, default: false, required: true },
        location: { type: Boolean, default: false, required: true },
    },
    defaultLocale: { type: String, default: "en", required: true, maxlength: 35 },
}, { timestamps: true });
profileSchema.index({ tenantId: 1 }, { unique: true });
profileSchema.index({ tenantId: 1, publishState: 1 });
const projectSchema = new Schema({
    ...tenantFields,
    title: { type: String, required: true, trim: true, maxlength: 160 },
    slug: {
        type: String,
        required: true,
        lowercase: true,
        trim: true,
        match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
        maxlength: 80,
    },
    summary: { type: String, trim: true, maxlength: 400 },
    description: { type: String, maxlength: 20_000 },
    techStack: { type: [String], default: [] },
    coverAsset: { type: Schema.Types.ObjectId, ref: "Asset", default: null },
    screenshots: { type: [{ type: Schema.Types.ObjectId, ref: "Asset" }], default: [] },
    liveUrl: { type: String },
    repoUrl: { type: String },
    status: {
        type: String,
        enum: ["planning", "development", "testing", "completed", "on_hold", "cancelled"],
        default: "planning",
        required: true,
    },
    featured: { type: Boolean, default: false, required: true },
    sortOrder: { type: Number, default: 0, required: true },
}, { timestamps: true });
projectSchema.index({ tenantId: 1, slug: 1 }, { unique: true });
projectSchema.index({ tenantId: 1, publishState: 1, sortOrder: 1 });
projectSchema.index({ tenantId: 1, status: 1 });
const skillSchema = new Schema({
    ...tenantFields,
    name: { type: String, required: true, trim: true, maxlength: 100 },
    category: { type: String, trim: true, maxlength: 80 },
    status: {
        type: String,
        enum: ["learning", "practicing", "completed", "needs_refresh"],
        default: "learning",
        required: true,
    },
    progressSelfReported: { type: Number, min: 0, max: 100, default: 0, required: true },
    evidenceProjectIds: { type: [{ type: Schema.Types.ObjectId, ref: "Project" }], default: [] },
}, { timestamps: true });
skillSchema.index({ tenantId: 1, publishState: 1, category: 1 });
skillSchema.index({ tenantId: 1, status: 1 });
const achievementSchema = new Schema({
    ...tenantFields,
    title: { type: String, required: true, trim: true, maxlength: 160 },
    type: {
        type: String,
        enum: ["certificate", "hackathon", "training", "education", "award"],
        required: true,
    },
    issuer: { type: String, trim: true, maxlength: 160 },
    credentialId: { type: String, trim: true, maxlength: 160 },
    issueDate: { type: Date },
    expiryDate: { type: Date },
    verificationUrl: { type: String },
    verificationStatus: {
        type: String,
        enum: ["owner_entered", "evidence_provided"],
        default: "owner_entered",
        required: true,
    },
    evidenceAsset: { type: Schema.Types.ObjectId, ref: "Asset", default: null },
    visibility: { type: String, enum: ["public", "private"], default: "private", required: true },
}, { timestamps: true });
achievementSchema.index({ tenantId: 1, publishState: 1, visibility: 1 });
achievementSchema.index({ tenantId: 1, type: 1 });
const careerEntrySchema = new Schema({
    ...tenantFields,
    kind: { type: String, enum: ["education", "experience", "learning"], required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    organization: { type: String, trim: true, maxlength: 160 },
    startDate: { type: Date },
    endDate: { type: Date },
    description: { type: String, maxlength: 10_000 },
}, { timestamps: true });
careerEntrySchema.index({ tenantId: 1, publishState: 1, kind: 1, startDate: -1 });
const goalSchema = new Schema({
    ...tenantFields,
    title: { type: String, required: true, trim: true, maxlength: 160 },
    horizon: { type: String, enum: ["short", "medium", "long"], required: true },
    targetDate: { type: Date },
    status: {
        type: String,
        enum: ["not_started", "in_progress", "completed", "on_hold"],
        default: "not_started",
        required: true,
    },
    description: { type: String, maxlength: 10_000 },
    relatedTechnologies: { type: [String], default: [] },
}, { timestamps: true });
goalSchema.index({ tenantId: 1, publishState: 1, horizon: 1 });
goalSchema.index({ tenantId: 1, status: 1, targetDate: 1 });
const contactMessageSchema = new Schema({
    ...tenantFields,
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    subject: { type: String, required: true, trim: true, maxlength: 160 },
    message: { type: String, required: true, trim: true, maxlength: 5_000 },
    status: { type: String, enum: ["new", "read", "archived"], default: "new", required: true },
    ipHash: { type: String, required: true, select: false },
}, { timestamps: true });
contactMessageSchema.index({ tenantId: 1, status: 1, createdAt: -1 });
contactMessageSchema.index({ tenantId: 1, publishState: 1 });
const assetSchema = new Schema({
    ...tenantFields,
    key: { type: String, required: true, unique: true },
    url: { type: String, required: true },
    mimeType: { type: String, enum: ["image/webp"], default: "image/webp", required: true },
    width: { type: Number, required: true },
    height: { type: Number, required: true },
    sizeBytes: { type: Number, required: true },
    storageProvider: { type: String, enum: ["local", "s3"], required: true },
}, { timestamps: true });
assetSchema.index({ tenantId: 1, key: 1 }, { unique: true });
assetSchema.index({ tenantId: 1, publishState: 1 });
const resumeSchema = new Schema({
    ...tenantFields,
    key: { type: String, required: true, unique: true },
    originalName: { type: String, required: true, trim: true, maxlength: 255 },
    mimeType: { type: String, enum: ["application/pdf"], required: true },
    sizeBytes: { type: Number, required: true, max: 10 * 1024 * 1024 },
    storageProvider: { type: String, enum: ["local", "s3"], required: true },
    visibility: { type: String, enum: ["public", "private"], default: "private", required: true },
}, { timestamps: true });
resumeSchema.index({ tenantId: 1, visibility: 1, createdAt: -1 });
const projectMilestoneSchema = new Schema({
    ...tenantFields,
    projectId: { type: Schema.Types.ObjectId, ref: "Project", required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 10_000 },
    date: { type: Date, required: true },
    status: {
        type: String,
        enum: ["planned", "in_progress", "completed"],
        default: "planned",
        required: true,
    },
    sortOrder: { type: Number, default: 0, required: true },
}, { timestamps: true });
projectMilestoneSchema.index({ tenantId: 1, projectId: 1, sortOrder: 1 });
projectMilestoneSchema.index({ tenantId: 1, projectId: 1, date: 1 });
const projectReleaseSchema = new Schema({
    ...tenantFields,
    projectId: { type: Schema.Types.ObjectId, ref: "Project", required: true },
    version: { type: String, required: true, trim: true, maxlength: 40 },
    normalizedVersion: { type: String, required: true, trim: true, maxlength: 40 },
    name: { type: String, trim: true, maxlength: 160 },
    releaseDate: { type: Date, required: true },
    notes: { type: String, trim: true, maxlength: 20_000 },
    changes: {
        type: [{
                type: { type: String, enum: ["added", "changed", "fixed", "removed"], required: true },
                description: { type: String, required: true, trim: true, maxlength: 2_000 },
            }],
        default: [],
    },
    sortOrder: { type: Number, default: 0, required: true },
}, { timestamps: true });
projectReleaseSchema.index({ tenantId: 1, projectId: 1, normalizedVersion: 1 }, { unique: true });
projectReleaseSchema.index({ tenantId: 1, projectId: 1, sortOrder: 1 });
const badgeDefinitionSchema = new Schema({
    ...tenantFields,
    title: { type: String, required: true, trim: true, maxlength: 160 },
    slug: { type: String, required: true, lowercase: true, trim: true, maxlength: 80 },
    criteria: { type: String, required: true, trim: true, maxlength: 4_000 },
    description: { type: String, trim: true, maxlength: 10_000 },
    archived: { type: Boolean, default: false, required: true },
}, { timestamps: true });
badgeDefinitionSchema.index({ tenantId: 1, slug: 1 }, { unique: true });
badgeDefinitionSchema.index({ tenantId: 1, archived: 1, createdAt: -1 });
const badgeAwardSchema = new Schema({
    ...tenantFields,
    definitionId: { type: Schema.Types.ObjectId, ref: "BadgeDefinition", required: true },
    publicId: { type: String, required: true, unique: true, minlength: 16, maxlength: 128 },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    criteria: { type: String, required: true, trim: true, maxlength: 4_000 },
    earnedAt: { type: Date, required: true },
    evidenceUrl: { type: String },
    verificationStatus: {
        type: String,
        enum: ["owner_entered", "evidence_provided"],
        default: "owner_entered",
        required: true,
    },
    revokedAt: { type: Date },
    revocationReason: { type: String, trim: true, maxlength: 1_000, select: false },
    revokedByUserId: { type: Schema.Types.ObjectId, ref: "User", select: false },
}, { timestamps: true });
badgeAwardSchema.index({ tenantId: 1, revokedAt: 1, earnedAt: -1 });
badgeAwardSchema.index({ tenantId: 1, publicId: 1 }, { unique: true });
const demoSeedManifestSchema = new Schema({
    ...tenantFields,
    seedKey: { type: String, required: true },
    profileIds: { type: [{ type: Schema.Types.ObjectId, ref: "Profile" }], default: [] },
    projectIds: { type: [{ type: Schema.Types.ObjectId, ref: "Project" }], default: [] },
    skillIds: { type: [{ type: Schema.Types.ObjectId, ref: "Skill" }], default: [] },
    achievementIds: { type: [{ type: Schema.Types.ObjectId, ref: "Achievement" }], default: [] },
    careerEntryIds: { type: [{ type: Schema.Types.ObjectId, ref: "CareerEntry" }], default: [] },
    goalIds: { type: [{ type: Schema.Types.ObjectId, ref: "Goal" }], default: [] },
}, { timestamps: true });
demoSeedManifestSchema.index({ tenantId: 1, seedKey: 1 }, { unique: true });
export const ProfileModel = model("Profile", profileSchema);
export const ProjectModel = model("Project", projectSchema);
export const SkillModel = model("Skill", skillSchema);
export const AchievementModel = model("Achievement", achievementSchema);
export const CareerEntryModel = model("CareerEntry", careerEntrySchema);
export const GoalModel = model("Goal", goalSchema);
export const ContactMessageModel = model("ContactMessage", contactMessageSchema);
export const AssetModel = model("Asset", assetSchema);
export const ResumeModel = model("Resume", resumeSchema);
export const ProjectMilestoneModel = model("ProjectMilestone", projectMilestoneSchema);
export const ProjectReleaseModel = model("ProjectRelease", projectReleaseSchema);
export const BadgeDefinitionModel = model("BadgeDefinition", badgeDefinitionSchema);
export const BadgeAwardModel = model("BadgeAward", badgeAwardSchema);
export const DemoSeedManifestModel = model("DemoSeedManifest", demoSeedManifestSchema);
