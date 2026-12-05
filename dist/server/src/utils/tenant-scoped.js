export function tenantScoped(model) {
    return {
        create(tenantId, document) {
            return model.create({ ...document, tenantId });
        },
        find(tenantId, filter = {}) {
            return model.find({ ...filter, tenantId });
        },
        findById(tenantId, id) {
            return model.findOne({ _id: id, tenantId });
        },
        countDocuments(tenantId, filter = {}) {
            return model.countDocuments({ ...filter, tenantId });
        },
        updateById(tenantId, id, update) {
            return model.updateOne({ _id: id, tenantId }, { $set: { ...update, tenantId } });
        },
        deleteById(tenantId, id) {
            return model.deleteOne({ _id: id, tenantId });
        },
    };
}
