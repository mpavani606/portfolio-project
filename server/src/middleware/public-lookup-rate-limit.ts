import rateLimit from "express-rate-limit";
import { fail } from "../utils/response.js";

export const publicLookupRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_request, response) => {
    fail(response, 429, {
      code: "RATE_LIMITED",
      message: "Too many public lookups. Please try again later.",
    });
  },
});
