import { ApiError } from "../utils/api-error.js";
export function getValidated(response, target) {
    const value = response.locals.validated?.[target];
    if (value === undefined) {
        throw new Error(`Missing validated request ${target}`);
    }
    return value;
}
export function validate(schema, target = "body") {
    return (request, response, next) => {
        const result = schema.safeParse(request[target]);
        if (!result.success) {
            const fields = {};
            for (const issue of result.error.issues) {
                const field = issue.path.length > 0 ? issue.path.join(".") : target;
                fields[field] = [...(fields[field] ?? []), issue.message];
            }
            next(new ApiError(400, "VALIDATION_ERROR", "Request validation failed", fields));
            return;
        }
        response.locals.validated = {
            ...(response.locals.validated ?? {}),
            [target]: result.data,
        };
        next();
    };
}
