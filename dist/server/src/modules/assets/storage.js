import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client, } from "@aws-sdk/client-s3";
import { env } from "../../config/env.js";
const safeKeyPattern = /^[a-f\d]{24}-[a-f\d-]{36}\.webp$/i;
const publicApiOrigin = env.PUBLIC_API_ORIGIN ?? `http://localhost:${env.PORT}`;
function assertSafeKey(key) {
    if (!safeKeyPattern.test(key)) {
        throw new Error("Invalid generated asset key");
    }
}
class LocalAssetStorage {
    provider = "local";
    root = resolve(env.UPLOAD_DIR);
    async put(tenantId, body) {
        const key = `${tenantId}-${randomUUID()}.webp`;
        assertSafeKey(key);
        await mkdir(this.root, { recursive: true });
        await writeFile(this.pathFor(key), body, { flag: "wx" });
        return {
            key,
            url: `${publicApiOrigin}/api/public/assets/${encodeURIComponent(key)}`,
        };
    }
    async remove(key) {
        assertSafeKey(key);
        try {
            await unlink(this.pathFor(key));
        }
        catch (error) {
            if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") {
                return;
            }
            throw error;
        }
    }
    async read(key) {
        assertSafeKey(key);
        try {
            return await readFile(this.pathFor(key));
        }
        catch (error) {
            if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") {
                return null;
            }
            throw error;
        }
    }
    pathFor(key) {
        const path = resolve(this.root, key);
        if (!path.startsWith(`${this.root}${sep}`)) {
            throw new Error("Asset path escaped the upload directory");
        }
        return path;
    }
}
class S3AssetStorage {
    provider = "s3";
    client;
    bucket;
    constructor(region, bucket) {
        this.client = new S3Client({ region });
        this.bucket = bucket;
    }
    async put(tenantId, body) {
        const key = `${tenantId}-${randomUUID()}.webp`;
        assertSafeKey(key);
        await this.client.send(new PutObjectCommand({
            Bucket: this.bucket,
            Key: key,
            Body: body,
            ContentType: "image/webp",
            CacheControl: "public, max-age=31536000, immutable",
            ServerSideEncryption: "AES256",
        }));
        return {
            key,
            url: `${publicApiOrigin}/api/public/assets/${encodeURIComponent(key)}`,
        };
    }
    async remove(key) {
        assertSafeKey(key);
        await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
    }
    async read(key) {
        assertSafeKey(key);
        const object = await this.client.send(new GetObjectCommand({
            Bucket: this.bucket,
            Key: key,
        }));
        return object.Body ? Buffer.from(await object.Body.transformToByteArray()) : null;
    }
}
function requiredS3Setting(value, name) {
    if (!value) {
        throw new Error(`${name} is required for S3 asset storage`);
    }
    return value;
}
export const assetStorage = env.ASSET_STORAGE_PROVIDER === "s3"
    ? new S3AssetStorage(requiredS3Setting(env.AWS_REGION, "AWS_REGION"), requiredS3Setting(env.S3_BUCKET, "S3_BUCKET"))
    : new LocalAssetStorage();
