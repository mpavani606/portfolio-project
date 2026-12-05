import mongoose from "mongoose";
import { env } from "./env.js";
import { logger } from "../utils/logger.js";
export async function connectDatabase(uri = env.MONGODB_URI) {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5_000 });
    logger.info("MongoDB connected");
}
export async function disconnectDatabase() {
    await mongoose.disconnect();
    logger.info("MongoDB disconnected");
}
export function isDatabaseReady() {
    return mongoose.connection.readyState === 1;
}
