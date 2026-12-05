import { Router } from "express";
import { z } from "zod";
import { acceptResumeUpload } from "../middleware/resume-upload.js";
import { getValidated, validate } from "../middleware/validate.js";
import { ResumeModel } from "../models/portfolio.js";
import { resumeStorage } from "../modules/assets/resume-storage.js";
import { ApiError } from "../utils/api-error.js";
import { getTenantId } from "../utils/request-context.js";
import { ok } from "../utils/response.js";
const router = Router();
const resumeIdParam = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) });
const visibilitySchema = z.object({ visibility: z.enum(["public", "private"]) });
function dto(resume) {
    return {
        id: resume._id.toString(),
        originalName: resume.originalName,
        mimeType: resume.mimeType,
        sizeBytes: resume.sizeBytes,
        visibility: resume.visibility,
        publishState: resume.publishState,
        createdAt: resume.createdAt.toISOString(),
        updatedAt: resume.updatedAt.toISOString(),
    };
}
router.get("/", async (request, response) => {
    const tenantId = getTenantId(request);
    const resumes = await ResumeModel.find({ tenantId }).sort({ createdAt: -1 });
    ok(response, resumes.map(dto));
});
router.post("/", acceptResumeUpload, async (request, response) => {
    const tenantId = getTenantId(request);
    const file = request.file;
    if (!file)
        throw new ApiError(400, "VALIDATION_ERROR", "A resume PDF is required", { resume: ["Resume file is required"] });
    const originalName = file.originalname.toLowerCase();
    if (!originalName.endsWith(".pdf")) {
        throw new ApiError(400, "VALIDATION_ERROR", "Resume file must have a .pdf extension", { resume: ["Resume file must have a .pdf extension"] });
    }
    if (file.buffer.length < 5 || file.buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
        throw new ApiError(400, "VALIDATION_ERROR", "The uploaded file is not a valid PDF", { resume: ["Invalid PDF signature"] });
    }
    const stored = await resumeStorage.put(tenantId.toString(), file.buffer);
    try {
        const resume = await ResumeModel.create({
            tenantId,
            key: stored.key,
            originalName: file.originalname,
            mimeType: "application/pdf",
            sizeBytes: file.buffer.length,
            storageProvider: resumeStorage.provider,
            visibility: "private",
            publishState: "draft",
        });
        response.status(201);
        ok(response, dto(resume));
    }
    catch (error) {
        await resumeStorage.remove(stored.key);
        throw error;
    }
});
router.patch("/:id", validate(resumeIdParam, "params"), validate(visibilitySchema), async (request, response) => {
    const tenantId = getTenantId(request);
    const { id } = getValidated(response, "params");
    const { visibility } = getValidated(response, "body");
    const resume = await ResumeModel.findOneAndUpdate({ _id: id, tenantId }, { $set: { visibility, publishState: visibility === "public" ? "published" : "draft" } }, { new: true, runValidators: true });
    if (!resume)
        throw new ApiError(404, "NOT_FOUND", "Resume not found");
    ok(response, dto(resume));
});
router.delete("/:id", validate(resumeIdParam, "params"), async (request, response) => {
    const tenantId = getTenantId(request);
    const { id } = getValidated(response, "params");
    const resume = await ResumeModel.findOne({ _id: id, tenantId });
    if (!resume)
        throw new ApiError(404, "NOT_FOUND", "Resume not found");
    await resumeStorage.remove(resume.key);
    await resume.deleteOne();
    ok(response, { deleted: true });
});
export default router;
