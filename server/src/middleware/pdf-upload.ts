import multer from "multer";
import type { RequestHandler } from "express";
import { ApiError } from "../utils/api-error.js";

const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_request, file, callback) => {
    if (file.mimetype !== "application/pdf") {
      callback(new ApiError(400, "VALIDATION_ERROR", "Only PDF files are accepted", {
        resume: ["Unsupported resume MIME type"],
      }));
      return;
    }
    callback(null, true);
  },
});

export const acceptPdfUpload: RequestHandler = (request, response, next) => {
  parser.single("resume")(request, response, (error: unknown) => {
    if (error instanceof multer.MulterError) {
      const message = error.code === "LIMIT_FILE_SIZE"
        ? "Resume must be 5 MB or smaller"
        : "Invalid resume upload";
      next(new ApiError(400, "VALIDATION_ERROR", message, { resume: [message] }));
      return;
    }
    if (error) next(error);
    else next();
  });
};
