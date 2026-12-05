import { ApiError } from "./api-error.js";
export function getTenantId(request) {
    if (!request.tenantId) {
        throw new ApiError(403, "FORBIDDEN", "An active workspace is required");
    }
    return request.tenantId;
}
