import { model, Schema } from "mongoose";
import { tenantScoped } from "../../utils/tenant-scoped.js";
const tenantRecordSchema = new Schema({
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    value: { type: String, required: true },
}, { timestamps: true });
export const TenantRecordModel = model("TenantIsolationFixture", tenantRecordSchema);
const scopedRecords = tenantScoped(TenantRecordModel);
export const tenantRecordResource = {
    async create(tenantId, value) {
        const record = await scopedRecords.create(tenantId, { value });
        return { id: record._id.toString() };
    },
    async findById(tenantId, id) {
        const record = await scopedRecords.findById(tenantId, id);
        return record ? { id: record._id.toString(), value: record.value } : null;
    },
    async updateById(tenantId, id, value) {
        const result = await scopedRecords.updateById(tenantId, id, { value });
        return result.matchedCount;
    },
    async deleteById(tenantId, id) {
        const result = await scopedRecords.deleteById(tenantId, id);
        return result.deletedCount;
    },
    async list(tenantId) {
        const records = await scopedRecords.find(tenantId);
        return records.map((record) => ({ id: record._id.toString() }));
    },
};
