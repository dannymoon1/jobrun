import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/**
 * Private file storage. Uses any S3-compatible bucket when S3_BUCKET is set,
 * otherwise a local folder (development). Files are never public: readers get
 * short-lived signed URLs, issued only after an access check.
 */
export interface Storage {
  put(key: string, bytes: Buffer, contentType: string): Promise<void>;
  signedUrl(key: string, opts: { ttlSec?: number; downloadName?: string }): Promise<string>;
  remove(key: string): Promise<void>;
  read?(key: string): Promise<Buffer>;
}

const DEFAULT_TTL = 5 * 60;

export function newKey(prefix: string, ext: string) {
  return `${prefix}/${Date.now().toString(36)}-${randomBytes(9).toString("base64url")}.${ext}`;
}

// ── S3 ──
function s3Storage(): Storage {
  const bucket = process.env.S3_BUCKET!;
  const client = new S3Client({
    region: process.env.S3_REGION || "auto",
    endpoint: process.env.S3_ENDPOINT || undefined,
    forcePathStyle: Boolean(process.env.S3_ENDPOINT),
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID!,
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
    },
  });
  return {
    async put(key, bytes, contentType) {
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: bytes, ContentType: contentType }));
    },
    async signedUrl(key, { ttlSec = DEFAULT_TTL, downloadName }) {
      const cmd = new GetObjectCommand({
        Bucket: bucket,
        Key: key,
        ResponseContentDisposition: downloadName ? contentDisposition(downloadName) : undefined,
      });
      return getSignedUrl(client, cmd, { expiresIn: ttlSec });
    },
    async remove(key) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
  };
}

// ── Local folder (dev) ──
export function localDir() {
  return path.resolve(/*turbopackIgnore: true*/ process.env.STORAGE_LOCAL_DIR || ".uploads");
}

function safePath(key: string) {
  const full = path.resolve(localDir(), key);
  if (!full.startsWith(localDir() + path.sep)) throw new Error("Bad storage key");
  return full;
}

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s) throw new Error("AUTH_SECRET is required to sign file URLs");
  return s;
}

export function signLocal(key: string, exp: number, name: string) {
  return createHmac("sha256", secret()).update(`${key}\n${exp}\n${name}`).digest("base64url");
}

export function verifyLocal(key: string, exp: number, name: string, sig: string) {
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const want = Buffer.from(signLocal(key, exp, name));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

function localStorage(): Storage {
  return {
    async put(key, bytes) {
      const p = safePath(key);
      await mkdir(/*turbopackIgnore: true*/ path.dirname(p), { recursive: true });
      await writeFile(/*turbopackIgnore: true*/ p, bytes);
    },
    async signedUrl(key, { ttlSec = DEFAULT_TTL, downloadName = "" }) {
      const exp = Math.floor(Date.now() / 1000) + ttlSec;
      const q = new URLSearchParams({ key, exp: String(exp), name: downloadName, sig: signLocal(key, exp, downloadName) });
      return `/api/files/local?${q}`;
    },
    async remove(key) {
      await rm(/*turbopackIgnore: true*/ safePath(key), { force: true });
    },
    async read(key) {
      return readFile(/*turbopackIgnore: true*/ safePath(key));
    },
  };
}

export function contentDisposition(name: string) {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

let instance: Storage | undefined;
export function storage(): Storage {
  if (!instance) instance = process.env.S3_BUCKET ? s3Storage() : localStorage();
  return instance;
}
export const usingLocalStorage = () => !process.env.S3_BUCKET;
