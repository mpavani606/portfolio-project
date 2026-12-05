import { tenantScoped } from "../../utils/tenant-scoped.js";
function documentId(document) {
    if (!document._id) {
        throw new Error("Persisted tenant resource has no identifier");
    }
    return document._id.toString();
}
export function tenantModelIsolationResource(fixture) {
    const scoped = tenantScoped(fixture.model);
    return {
        async create(tenantId, value) {
            const document = await scoped.create(tenantId, fixture.build(value));
            return { id: documentId(document) };
        },
        async findById(tenantId, id) {
            const document = await scoped.findById(tenantId, id);
            return document
                ? { id: documentId(document), value: fixture.getValue(document) }
                : null;
        },
        async updateById(tenantId, id, value) {
            const result = await scoped.updateById(tenantId, id, fixture.update(value));
            return result.matchedCount;
        },
        async deleteById(tenantId, id) {
            const result = await scoped.deleteById(tenantId, id);
            return result.deletedCount;
        },
        async list(tenantId) {
            const documents = await scoped.find(tenantId);
            return documents.map((document) => ({ id: documentId(document) }));
        },
    };
}
