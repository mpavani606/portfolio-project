import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { env } from "../../config/env.js";
const safeKeyPattern = /^[a-f\d]{24}-[a-f\d-]{36}\.pdf$/i;
function assertSafeKey(key) {
    if (!safeKeyPattern.test(key))
        throw new Error("Invalid generated resume key");
}
class LocalResumeStorage {
    provider = "local";
    root = resolve(env.UPLOAD_DIR, "resumes");
    async put(tenantId, body) {
        const key = `${tenantId}-${randomUUID()}.pdf`;
        assertSafeKey(key);
        await mkdir(this.root, { recursive: true });
        await writeFile(resolve(this.root, key), body, { flag: "wx" });
        return { key };
    }
    async remove(key) {
        assertSafeKey(key);
        try {
            await unlink(resolve(this.root, key));
        }
        catch (error) {
            if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT")
                return;
            throw error;
        }
    }
    async read(key) {
        assertSafeKey(key);
        const path = resolve(this.root, key);
        if (!path.startsWith(`${this.root}${sep}`))
            return null;
        try {
            return await readFile(path);
        }
        catch (error) {
            if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT")
                return null;
            throw error;
        }
    }
}
class S3ResumeStorage {
    provider = "s3";
    client;
    bucket;
    constructor(region, bucket) {
        this.client = new S3Client({ region });
        this.bucket = bucket;
    }
    async put(tenantId, body) {
        const key = `${tenantId}-${randomUUID()}.pdf`;
        assertSafeKey(key);
        await this.client.send(new PutObjectCommand({
            Bucket: this.bucket,
            Key: `resumes/${key}`,
            Body: body,
            ContentType: "application/pdf",
            ServerSideEncryption: "AES256",
        }));
        return { key };
    }
    async remove(key) {
        assertSafeKey(key);
        await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: `resumes/${key}` }));
    }
    async read(key) {
        assertSafeKey(key);
        const object = await this.client.send(new GetObjectCommand({
            Bucket: this.bucket,
            Key: `resumes/${key}`,
        }));
        return object.Body ? Buffer.from(await object.Body.transformToByteArray()) : null;
    }
}
function required(value, name) {
    if (!value)
        throw new Error(`${name} is required for S3 resume storage`);
    return value;
}
export const resumeStorage = env.ASSET_STORAGE_PROVIDER === "s3"
    ? new S3ResumeStorage(required(env.AWS_REGION, "AWS_REGION"), required(env.S3_BUCKET, "S3_BUCKET"))
    : new LocalResumeStorage();
