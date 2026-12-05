export function ok(response, data, meta) {
    return response.json({
        success: true,
        data,
        ...(meta === undefined ? {} : { meta }),
    });
}
export function fail(response, statusCode, error) {
    return response.status(statusCode).json({ success: false, error });
}
