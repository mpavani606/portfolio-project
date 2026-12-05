import { randomUUID } from "node:crypto";
export const requestId = (_request, response, next) => {
    response.setHeader("x-request-id", randomUUID());
    next();
};
