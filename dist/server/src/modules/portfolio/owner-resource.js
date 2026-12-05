import { resourceIdParamsSchema, resourceListQuerySchema, publishStateInputSchema } from "../../../../shared/portfolio.js";
import { getValidated, validate } from "../../middleware/validate.js";
import { tenantScoped } from "../../utils/tenant-scoped.js";
import { ApiError } from "../../utils/api-error.js";
import { getTenantId } from "../../utils/request-context.js";
import { ok } from "../../utils/response.js";
function isDuplicateKeyError(error) {
    return (typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === 11000);
}
function duplicateAsConflict(field) {
    throw new ApiError(409, "CONFLICT", "A resource with that unique value already exists", {
        [field]: ["This value is already in use"],
    });
}
function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function buildFilter(query, options) {
    const filter = {};
    if (query.q) {
        const expression = new RegExp(escapeRegex(query.q), "i");
        Object.assign(filter, {
            $or: options.searchFields.map((field) => ({ [field]: expression })),
        });
    }
    if (query.status) {
        if (!options.statusField || !options.statusValues?.includes(query.status)) {
            throw new ApiError(400, "VALIDATION_ERROR", "Invalid status filter", {
                status: [`Allowed values: ${(options.statusValues ?? []).join(", ")}`],
            });
        }
        Object.assign(filter, { [options.statusField]: query.status });
    }
    return filter;
}
function getSort(query, options) {
    if (!query.sort) {
        return options.defaultSort ?? { createdAt: -1 };
    }
    const descending = query.sort.startsWith("-");
    const requested = descending ? query.sort.slice(1) : query.sort;
    const field = options.sortFields[requested];
    if (!field) {
        throw new ApiError(400, "VALIDATION_ERROR", "Invalid sort field", {
            sort: [`Allowed values: ${Object.keys(options.sortFields).join(", ")}`],
        });
    }
    return { [field]: descending ? -1 : 1, _id: 1 };
}
export function registerOwnerResource(router, options) {
    const scoped = tenantScoped(options.model);
    router.get(options.path, validate(resourceListQuerySchema, "query"), (async (request, response) => {
        const tenantId = getTenantId(request);
        const query = getValidated(response, "query");
        const filter = buildFilter(query, options);
        const [documents, total] = await Promise.all([
            scoped
                .find(tenantId, filter)
                .sort(getSort(query, options))
                .skip((query.page - 1) * query.limit)
                .limit(query.limit)
                .exec(),
            scoped.countDocuments(tenantId, filter),
        ]);
        ok(response, documents.map(options.serialize), {
            page: query.page,
            limit: query.limit,
            total,
            pages: Math.ceil(total / query.limit),
        });
    }));
    router.post(options.path, validate(options.createSchema), (async (request, response) => {
        const tenantId = getTenantId(request);
        const input = getValidated(response, "body");
        await options.beforeCreate?.(tenantId, input);
        try {
            const document = await scoped.create(tenantId, options.toCreate(input));
            response.status(201);
            ok(response, options.serialize(document));
        }
        catch (error) {
            if (isDuplicateKeyError(error)) {
                duplicateAsConflict(options.uniqueField ?? "resource");
            }
            throw error;
        }
    }));
    router.get(`${options.path}/:id`, validate(resourceIdParamsSchema, "params"), async (request, response) => {
        const tenantId = getTenantId(request);
        const { id } = getValidated(response, "params");
        const document = await scoped.findById(tenantId, id);
        if (!document) {
            throw new ApiError(404, "NOT_FOUND", "Resource not found");
        }
        ok(response, options.serialize(document));
    });
    router.patch(`${options.path}/:id/publish`, validate(resourceIdParamsSchema, "params"), validate(publishStateInputSchema), async (request, response) => {
        const tenantId = getTenantId(request);
        const { id } = getValidated(response, "params");
        const { publishState } = getValidated(response, "body");
        const updated = await options.model.updateOne({ _id: id, tenantId }, { $set: { publishState } });
        if (updated.matchedCount === 0) {
            throw new ApiError(404, "NOT_FOUND", "Resource not found");
        }
        const document = await scoped.findById(tenantId, id);
        if (!document) {
            throw new ApiError(404, "NOT_FOUND", "Resource not found");
        }
        ok(response, options.serialize(document));
    });
    router.patch(`${options.path}/:id`, validate(resourceIdParamsSchema, "params"), validate(options.updateSchema), (async (request, response) => {
        const tenantId = getTenantId(request);
        const { id } = getValidated(response, "params");
        const input = getValidated(response, "body");
        await options.beforeUpdate?.(tenantId, input, id);
        let updated;
        try {
            updated = await scoped.updateById(tenantId, id, options.toUpdate(input));
        }
        catch (error) {
            if (isDuplicateKeyError(error)) {
                duplicateAsConflict(options.uniqueField ?? "resource");
            }
            throw error;
        }
        if (updated.matchedCount === 0) {
            throw new ApiError(404, "NOT_FOUND", "Resource not found");
        }
        const document = await scoped.findById(tenantId, id);
        if (!document) {
            throw new ApiError(404, "NOT_FOUND", "Resource not found");
        }
        ok(response, options.serialize(document));
    }));
    router.delete(`${options.path}/:id`, validate(resourceIdParamsSchema, "params"), async (request, response) => {
        const tenantId = getTenantId(request);
        const { id } = getValidated(response, "params");
        await options.beforeDelete?.(tenantId, id);
        const deleted = await scoped.deleteById(tenantId, id);
        if (deleted.deletedCount === 0) {
            throw new ApiError(404, "NOT_FOUND", "Resource not found");
        }
        ok(response, { deleted: true });
    });
}
