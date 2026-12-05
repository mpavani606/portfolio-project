import { Router } from "express";
import {
  credentialIdParamsSchema,
  credentialVerifySchema,
  type CredentialVerifyInput,
} from "../../../shared/passports.js";
import { requireAuth, requireRole, requireVerified } from "../middleware/auth.js";
import { getValidated, validate } from "../middleware/validate.js";
import { recordIssuerVerification } from "../modules/passports/credential-verification.service.js";
import { credentialOwnerDto } from "../modules/passports/serializers.js";
import { ApiError } from "../utils/api-error.js";
import { ok } from "../utils/response.js";

const router = Router();
router.use(requireAuth, requireVerified, requireRole("superadmin"));

router.post(
  "/credentials/:id/verify",
  validate(credentialIdParamsSchema, "params"),
  validate(credentialVerifySchema),
  async (request, response) => {
    const { id } = getValidated<{ id: string }>(response, "params");
    const input = getValidated<CredentialVerifyInput>(response, "body");
    const credential = await recordIssuerVerification(id, input);
    if (!credential) throw new ApiError(404, "NOT_FOUND", "Credential not found");
    ok(response, credentialOwnerDto(credential));
  },
);

export default router;
