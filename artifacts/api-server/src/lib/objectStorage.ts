import { Storage, File } from "@google-cloud/storage";
import { withResourceLease } from "@workspace/db";
import { Readable, Writable } from "stream";
import { createReadStream, createWriteStream } from "fs";
import { pipeline } from "stream/promises";
import { randomUUID } from "crypto";
import {
  ObjectAclPolicy,
  ObjectPermission,
  canAccessObject,
  getObjectAclPolicy,
  setObjectAclPolicy,
} from "./objectAcl.js";

const REPLIT_SIDECAR_ENDPOINT = "http://127.0.0.1:1106";

export const objectStorageClient = new Storage({
  credentials: {
    audience: "replit",
    subject_token_type: "access_token",
    token_url: `${REPLIT_SIDECAR_ENDPOINT}/token`,
    type: "external_account",
    credential_source: {
      url: `${REPLIT_SIDECAR_ENDPOINT}/credential`,
      format: {
        type: "json",
        subject_token_field_name: "access_token",
      },
    },
    universe_domain: "googleapis.com",
  },
  projectId: "",
});

export class ObjectNotFoundError extends Error {
  constructor() {
    super("Object not found");
    this.name = "ObjectNotFoundError";
    Object.setPrototypeOf(this, ObjectNotFoundError.prototype);
  }
}

type GcsWriteOptions = Parameters<File["createWriteStream"]>[0];
const OBJECT_STORAGE_TRANSFER_TIMEOUT_MS = 15 * 60_000;

function transferError(reason: unknown, fallback: string): Error {
  return reason instanceof Error ? reason : new Error(typeof reason === "string" ? reason : fallback);
}

async function runBoundedTransfer(
  createStreams: () => [Readable, Writable],
): Promise<void> {
  const deadline = Date.now() + OBJECT_STORAGE_TRANSFER_TIMEOUT_MS;
  await withResourceLease("object_storage_transfer", async ({ signal: leaseSignal }) => {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) throw new Error("Object storage transfer deadline exceeded");

    const [source, destination] = createStreams();
    const controller = new AbortController();
    const abortTransfer = (reason: unknown, fallback: string) => {
      const error = transferError(reason, fallback);
      if (!controller.signal.aborted) controller.abort(error);
      source.destroy(error);
      destination.destroy(error);
    };
    const onLeaseAbort = () => abortTransfer(leaseSignal.reason, "Object storage transfer lease aborted");
    const timer = setTimeout(
      () => abortTransfer(new Error("Object storage transfer deadline exceeded"), "Object storage transfer deadline exceeded"),
      remainingMs,
    );
    timer.unref?.();
    if (leaseSignal.aborted) onLeaseAbort();
    else leaseSignal.addEventListener("abort", onLeaseAbort, { once: true });

    try {
      await pipeline(source, destination, { signal: controller.signal });
    } finally {
      clearTimeout(timer);
      leaseSignal.removeEventListener("abort", onLeaseAbort);
    }
  }, { waitMs: OBJECT_STORAGE_TRANSFER_TIMEOUT_MS });
}

async function writeBufferAbortable(file: File, buffer: Buffer, options: GcsWriteOptions): Promise<void> {
  await runBoundedTransfer(() => [Readable.from(buffer), file.createWriteStream(options)]);
}

async function readBufferAbortable(file: File): Promise<Buffer> {
  const chunks: Buffer[] = [];
  await runBoundedTransfer(() => {
    const sink = new Writable({
      write(chunk, _encoding, callback) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        callback();
      },
    });
    return [file.createReadStream(), sink];
  });
  return Buffer.concat(chunks);
}

async function downloadFileAbortable(file: File, destination: string): Promise<void> {
  await runBoundedTransfer(() => [file.createReadStream(), createWriteStream(destination)]);
}

async function uploadFileAbortable(file: File, sourcePath: string, options: GcsWriteOptions): Promise<void> {
  await runBoundedTransfer(() => [createReadStream(sourcePath), file.createWriteStream(options)]);
}

export class ObjectStorageService {
  constructor() {}

  getPublicObjectSearchPaths(): Array<string> {
    const pathsStr = process.env.PUBLIC_OBJECT_SEARCH_PATHS || "";
    const paths = Array.from(
      new Set(
        pathsStr
          .split(",")
          .map((path) => path.trim())
          .filter((path) => path.length > 0)
      )
    );
    if (paths.length === 0) {
      throw new Error(
        "PUBLIC_OBJECT_SEARCH_PATHS not set. Create a bucket in 'Object Storage' " +
          "tool and set PUBLIC_OBJECT_SEARCH_PATHS env var (comma-separated paths)."
      );
    }
    return paths;
  }

  getPrivateObjectDir(): string {
    const dir = process.env.PRIVATE_OBJECT_DIR || "";
    if (!dir) {
      throw new Error(
        "PRIVATE_OBJECT_DIR not set. Create a bucket in 'Object Storage' " +
          "tool and set PRIVATE_OBJECT_DIR env var."
      );
    }
    return dir;
  }

  async searchPublicObject(filePath: string): Promise<File | null> {
    for (const searchPath of this.getPublicObjectSearchPaths()) {
      const fullPath = `${searchPath}/${filePath}`;

      const { bucketName, objectName } = parseObjectPath(fullPath);
      const bucket = objectStorageClient.bucket(bucketName);
      const file = bucket.file(objectName);

      const [exists] = await file.exists();
      if (exists) {
        return file;
      }
    }

    return null;
  }

  async downloadObject(
    file: File,
    cacheTtlSec: number = 3600,
    range?: { start: number; end?: number },
  ): Promise<Response> {
    const [metadata] = await file.getMetadata();
    const aclPolicy = await getObjectAclPolicy(file);
    const isPublic = aclPolicy?.visibility === "public";
    const totalSize = Number(metadata.size ?? 0);

    const headers: Record<string, string> = {
      "Content-Type": (metadata.contentType as string) || "application/octet-stream",
      "Cache-Control": `${isPublic ? "public" : "private"}, max-age=${cacheTtlSec}`,
      "Accept-Ranges": "bytes",
    };

    if (range !== undefined && totalSize > 0) {
      const start = range.start;
      const end = range.end !== undefined ? Math.min(range.end, totalSize - 1) : totalSize - 1;
      const chunkSize = end - start + 1;
      headers["Content-Range"] = `bytes ${start}-${end}/${totalSize}`;
      headers["Content-Length"] = String(chunkSize);
      const nodeStream = file.createReadStream({ start, end });
      const webStream = Readable.toWeb(nodeStream) as ReadableStream;
      return new Response(webStream, { status: 206, headers });
    }

    if (totalSize > 0) {
      headers["Content-Length"] = String(totalSize);
    }
    const nodeStream = file.createReadStream();
    const webStream = Readable.toWeb(nodeStream) as ReadableStream;
    return new Response(webStream, { headers });
  }

  async getObjectEntityUploadURL(ext?: string, userId?: string): Promise<string> {
    const privateObjectDir = this.getPrivateObjectDir();
    if (!privateObjectDir) {
      throw new Error(
        "PRIVATE_OBJECT_DIR not set. Create a bucket in 'Object Storage' " +
          "tool and set PRIVATE_OBJECT_DIR env var."
      );
    }

    const objectId = randomUUID();
    const suffix = ext ? `.${ext}` : "";
    const ownerPrefix = userId ? `${userId}/` : "";
    const fullPath = `${privateObjectDir}/uploads/${ownerPrefix}${objectId}${suffix}`;

    const { bucketName, objectName } = parseObjectPath(fullPath);

    return signObjectURL({
      bucketName,
      objectName,
      method: "PUT",
      ttlSec: 900,
    });
  }

  async getObjectEntityFile(objectPath: string): Promise<File> {
    if (!objectPath.startsWith("/objects/")) {
      throw new ObjectNotFoundError();
    }

    const parts = objectPath.slice(1).split("/");
    if (parts.length < 2) {
      throw new ObjectNotFoundError();
    }

    const entityId = parts.slice(1).join("/");
    let entityDir = this.getPrivateObjectDir();
    if (!entityDir.endsWith("/")) {
      entityDir = `${entityDir}/`;
    }
    const objectEntityPath = `${entityDir}${entityId}`;
    const { bucketName, objectName } = parseObjectPath(objectEntityPath);
    const bucket = objectStorageClient.bucket(bucketName);
    const objectFile = bucket.file(objectName);
    const [exists] = await objectFile.exists();
    if (!exists) {
      throw new ObjectNotFoundError();
    }
    return objectFile;
  }

  // Permanently delete an object by its /objects/... path. Best-effort:
  // silently ignores blank paths and objects that no longer exist.
  async deleteObject(objectPath: string | null | undefined): Promise<void> {
    if (!objectPath || !objectPath.startsWith("/objects/")) return;
    const parts = objectPath.slice(1).split("/");
    if (parts.length < 2) return;
    const entityId = parts.slice(1).join("/");
    let entityDir = this.getPrivateObjectDir();
    if (!entityDir.endsWith("/")) entityDir = `${entityDir}/`;
    const objectEntityPath = `${entityDir}${entityId}`;
    const { bucketName, objectName } = parseObjectPath(objectEntityPath);
    const bucket = objectStorageClient.bucket(bucketName);
    await bucket.file(objectName).delete({ ignoreNotFound: true });
  }

  // Delete every stored asset for a video: the MP4, its thumbnail, and any
  // per-clip files. Each delete is independent and best-effort.
  async deleteVideoAssets(video: {
    videoObjectPath?: string | null;
    previewObjectPath?: string | null;
    thumbnailObjectPath?: string | null;
    clips?: unknown;
  }): Promise<void> {
    const paths: string[] = [];
    if (video.videoObjectPath) paths.push(video.videoObjectPath);
    if (video.previewObjectPath) paths.push(video.previewObjectPath);
    if (video.thumbnailObjectPath) paths.push(video.thumbnailObjectPath);
    if (Array.isArray(video.clips)) {
      for (const c of video.clips) {
        const p = c && typeof c === "object" ? (c as { objectPath?: unknown }).objectPath : null;
        if (typeof p === "string") paths.push(p);
      }
    }
    await Promise.all(paths.map((p) => this.deleteObject(p).catch(() => {})));
  }

  async getVideoSignedUrl(videoId: string, ttlSec: number = 3600): Promise<string> {
    const privateObjectDir = this.getPrivateObjectDir();
    const objectEntityPath = `${privateObjectDir}/videos/${videoId}.mp4`;
    const { bucketName, objectName } = parseObjectPath(objectEntityPath);
    return signObjectURL({ bucketName, objectName, method: "GET", ttlSec });
  }

  async getObjectEntitySignedUrl(objectPath: string, ttlSec: number = 3600): Promise<string> {
    if (!objectPath.startsWith("/objects/")) throw new ObjectNotFoundError();
    const parts = objectPath.slice(1).split("/");
    if (parts.length < 2) throw new ObjectNotFoundError();
    const entityId = parts.slice(1).join("/");
    let entityDir = this.getPrivateObjectDir();
    if (!entityDir.endsWith("/")) entityDir = `${entityDir}/`;
    const objectEntityPath = `${entityDir}${entityId}`;
    const { bucketName, objectName } = parseObjectPath(objectEntityPath);
    return signObjectURL({ bucketName, objectName, method: "GET", ttlSec });
  }

  async getThumbnailSignedUrl(videoId: string, ttlSec: number = 3600): Promise<string> {
    const privateObjectDir = this.getPrivateObjectDir();
    const objectEntityPath = `${privateObjectDir}/thumbnails/${videoId}.jpg`;
    const { bucketName, objectName } = parseObjectPath(objectEntityPath);
    return signObjectURL({ bucketName, objectName, method: "GET", ttlSec });
  }

  async uploadVideoFromUrl(videoUrl: string, videoId: string): Promise<string> {
    const privateObjectDir = this.getPrivateObjectDir();
    const objectEntityPath = `${privateObjectDir}/videos/${videoId}.mp4`;
    const { bucketName, objectName } = parseObjectPath(objectEntityPath);
    const bucket = objectStorageClient.bucket(bucketName);
    const file = bucket.file(objectName);

    const res = await fetch(videoUrl, { signal: AbortSignal.timeout(120_000) });
    if (!res.ok) throw new Error(`Failed to download video from AI provider: HTTP ${res.status}`);

    const buffer = Buffer.from(await res.arrayBuffer());
    await writeBufferAbortable(file, buffer, { metadata: { contentType: "video/mp4" }, resumable: buffer.length > 5 * 1024 * 1024 });

    return `/objects/videos/${videoId}.mp4`;
  }

  async uploadVideoBuffer(buffer: Buffer, videoId: string): Promise<string> {
    const privateObjectDir = this.getPrivateObjectDir();
    const objectEntityPath = `${privateObjectDir}/videos/${videoId}.mp4`;
    const { bucketName, objectName } = parseObjectPath(objectEntityPath);
    const bucket = objectStorageClient.bucket(bucketName);
    const file = bucket.file(objectName);
    await writeBufferAbortable(file, buffer, { metadata: { contentType: "video/mp4" }, resumable: buffer.length > 5 * 1024 * 1024 });
    return `/objects/videos/${videoId}.mp4`;
  }

  /** Smaller 720p copy of a finished video card, easier to email. */
  async uploadVideoSmallBuffer(buffer: Buffer, videoId: string): Promise<string> {
    const privateObjectDir = this.getPrivateObjectDir();
    const objectEntityPath = `${privateObjectDir}/video-small/${videoId}.mp4`;
    const { bucketName, objectName } = parseObjectPath(objectEntityPath);
    const file = objectStorageClient.bucket(bucketName).file(objectName);
    await writeBufferAbortable(file, buffer, { metadata: { contentType: "video/mp4" }, resumable: buffer.length > 5 * 1024 * 1024 });
    return `/objects/video-small/${videoId}.mp4`;
  }

  /** Signed URL for the 720p copy, or null when this video has none. */
  async getVideoSmallSignedUrl(videoId: string, ttlSec: number = 3600): Promise<string | null> {
    const objectPath = `/objects/video-small/${videoId}.mp4`;
    if (!(await this.objectExists(objectPath))) return null;
    return this.getObjectEntitySignedUrl(objectPath, ttlSec);
  }

  async uploadVideoPreviewBuffer(buffer: Buffer, videoId: string): Promise<string> {
    const privateObjectDir = this.getPrivateObjectDir();
    const objectEntityPath = `${privateObjectDir}/video-previews/${videoId}.mp4`;
    const { bucketName, objectName } = parseObjectPath(objectEntityPath);
    const bucket = objectStorageClient.bucket(bucketName);
    const file = bucket.file(objectName);
    await writeBufferAbortable(file, buffer, { metadata: { contentType: "video/mp4" }, resumable: buffer.length > 5 * 1024 * 1024 });
    return `/objects/video-previews/${videoId}.mp4`;
  }

  async downloadObjectBuffer(objectPath: string): Promise<Buffer> {
    const file = await this.getObjectEntityFile(objectPath);
    return readBufferAbortable(file);
  }

  async objectExists(objectPath: string): Promise<boolean> {
    try {
      await this.getObjectEntityFile(objectPath);
      return true;
    } catch (err) {
      if (err instanceof ObjectNotFoundError) return false;
      throw err;
    }
  }

  // Persist an AI-generated song so it can feed the generator like an upload.
  /** A creator's brand kit (watermark, colours, voice) as private JSON. */
  async uploadBrandKit(userId: string, json: string): Promise<string> {
    const objectEntityPath = `${this.getPrivateObjectDir()}/brand-kits/${userId}.json`;
    const { bucketName, objectName } = parseObjectPath(objectEntityPath);
    const file = objectStorageClient.bucket(bucketName).file(objectName);
    await writeBufferAbortable(file, Buffer.from(json, "utf8"), { metadata: { contentType: "application/json" }, resumable: false });
    return `/objects/brand-kits/${userId}.json`;
  }

  /** Shared holiday-card theme music (one file per theme, used by every card). */
  async uploadHolidayMusic(theme: string, buffer: Buffer): Promise<string> {
    const objectEntityPath = `${this.getPrivateObjectDir()}/holiday-music/${theme}.mp3`;
    const { bucketName, objectName } = parseObjectPath(objectEntityPath);
    const file = objectStorageClient.bucket(bucketName).file(objectName);
    await writeBufferAbortable(file, buffer, { metadata: { contentType: "audio/mpeg" }, resumable: false });
    return `/objects/holiday-music/${theme}.mp3`;
  }

  /** A ready-made card voice (or its timing JSON), shared by every card. */
  async uploadHolidayVoice(name: string, buffer: Buffer, contentType: string): Promise<string> {
    if (!/^[a-z]+\/\d+-(female|male)\.(mp3|json)$/.test(name)) throw new Error("Bad holiday voice name");
    const objectEntityPath = `${this.getPrivateObjectDir()}/holiday-voices/${name}`;
    const { bucketName, objectName } = parseObjectPath(objectEntityPath);
    const file = objectStorageClient.bucket(bucketName).file(objectName);
    await writeBufferAbortable(file, buffer, { metadata: { contentType }, resumable: false });
    return `/objects/holiday-voices/${name}`;
  }

  async uploadAudioBuffer(buffer: Buffer, songId: string, ext = "mp3", userId?: string): Promise<string> {
    const privateObjectDir = this.getPrivateObjectDir();
    const ownerPrefix = userId ? `${userId}/` : "";
    const objectEntityPath = `${privateObjectDir}/audio/${ownerPrefix}${songId}.${ext}`;
    const { bucketName, objectName } = parseObjectPath(objectEntityPath);
    const bucket = objectStorageClient.bucket(bucketName);
    const file = bucket.file(objectName);
    const contentType = ext === "wav" ? "audio/wav" : "audio/mpeg";
    await writeBufferAbortable(file, buffer, { metadata: { contentType }, resumable: buffer.length > 5 * 1024 * 1024 });
    return `/objects/audio/${ownerPrefix}${songId}.${ext}`;
  }

  async uploadThumbnailBuffer(buffer: Buffer, videoId: string): Promise<string> {
    const privateObjectDir = this.getPrivateObjectDir();
    const objectEntityPath = `${privateObjectDir}/thumbnails/${videoId}.jpg`;
    const { bucketName, objectName } = parseObjectPath(objectEntityPath);
    const bucket = objectStorageClient.bucket(bucketName);
    const file = bucket.file(objectName);
    await writeBufferAbortable(file, buffer, { metadata: { contentType: "image/jpeg" }, resumable: false });
    return `/objects/thumbnails/${videoId}.jpg`;
  }

  // Persist a generated narrative still. Image sequences are job inputs on later
  // recovery attempts, so keep them in private storage rather than depending on
  // a provider-hosted URL that may expire.
  async uploadNarrativeImageBuffer(buffer: Buffer, jobId: string, index: number): Promise<string> {
    const privateObjectDir = this.getPrivateObjectDir();
    const objectEntityPath = `${privateObjectDir}/narrative-images/${jobId}/${index}.jpg`;
    const { bucketName, objectName } = parseObjectPath(objectEntityPath);
    const file = objectStorageClient.bucket(bucketName).file(objectName);
    await writeBufferAbortable(file, buffer, { metadata: { contentType: "image/jpeg" }, resumable: buffer.length > 5 * 1024 * 1024 });
    return `/objects/narrative-images/${jobId}/${index}.jpg`;
  }

  async uploadPhotoAnimationSourceBuffer(
    buffer: Buffer,
    jobId: string,
    contentType: "image/jpeg" | "image/png" | "image/webp",
  ): Promise<string> {
    const privateObjectDir = this.getPrivateObjectDir();
    const extension = contentType === "image/jpeg" ? "jpg" : contentType === "image/png" ? "png" : "webp";
    const objectEntityPath = `${privateObjectDir}/photo-animation-sources/${jobId}/source.${extension}`;
    const { bucketName, objectName } = parseObjectPath(objectEntityPath);
    const file = objectStorageClient.bucket(bucketName).file(objectName);
    await writeBufferAbortable(file, buffer, {
      resumable: buffer.length > 5 * 1024 * 1024,
      metadata: { contentType, cacheControl: "private, max-age=3600" },
    });
    return `/objects/photo-animation-sources/${jobId}/source.${extension}`;
  }

  async copyObjectEntityToNarrativeImage(
    sourceObjectPath: string,
    jobId: string,
    index: number,
  ): Promise<string> {
    const source = await this.getObjectEntityFile(sourceObjectPath);
    const privateObjectDir = this.getPrivateObjectDir();
    const objectEntityPath = `${privateObjectDir}/narrative-images/${jobId}/${index}.jpg`;
    const { bucketName, objectName } = parseObjectPath(objectEntityPath);
    const destination = objectStorageClient.bucket(bucketName).file(objectName);
    await runBoundedTransfer(() => [
      source.createReadStream(),
      destination.createWriteStream({ metadata: { contentType: "image/jpeg" } }),
    ]);
    return `/objects/narrative-images/${jobId}/${index}.jpg`;
  }

  // Persist a reusable still from an images-only job. These objects are later
  // added directly to a Remix Lab timeline as photo segments.
  async uploadImagePackBuffer(buffer: Buffer, jobId: string, index: number): Promise<string> {
    const privateObjectDir = this.getPrivateObjectDir();
    const objectEntityPath = `${privateObjectDir}/image-packs/${jobId}/${index}.jpg`;
    const { bucketName, objectName } = parseObjectPath(objectEntityPath);
    const file = objectStorageClient.bucket(bucketName).file(objectName);
    await writeBufferAbortable(file, buffer, {
      resumable: false,
      metadata: { contentType: "image/jpeg", cacheControl: "private, max-age=3600" },
    });
    return `/objects/image-packs/${jobId}/${index}.jpg`;
  }

  // Persist a single generated clip so it can be reused by a later remix without
  // regenerating it. Returns the /objects/... path stored on videos.clips.
  async uploadClipBuffer(buffer: Buffer, videoId: string, index: number): Promise<string> {
    const privateObjectDir = this.getPrivateObjectDir();
    const objectEntityPath = `${privateObjectDir}/clips/${videoId}/${index}.mp4`;
    const { bucketName, objectName } = parseObjectPath(objectEntityPath);
    const bucket = objectStorageClient.bucket(bucketName);
    const file = bucket.file(objectName);
    await writeBufferAbortable(file, buffer, { metadata: { contentType: "video/mp4" }, resumable: buffer.length > 5 * 1024 * 1024 });
    return `/objects/clips/${videoId}/${index}.mp4`;
  }

  // Persist a vertical teaser cut for TikTok/Shorts. Returns the /objects/...
  // path stored on videos.teasers.
  async uploadTeaserBuffer(buffer: Buffer, videoId: string, index: number): Promise<string> {
    const privateObjectDir = this.getPrivateObjectDir();
    const objectEntityPath = `${privateObjectDir}/teasers/${videoId}/${index}.mp4`;
    const { bucketName, objectName } = parseObjectPath(objectEntityPath);
    const bucket = objectStorageClient.bucket(bucketName);
    const file = bucket.file(objectName);
    await writeBufferAbortable(file, buffer, { metadata: { contentType: "video/mp4" }, resumable: buffer.length > 5 * 1024 * 1024 });
    return `/objects/teasers/${videoId}/${index}.mp4`;
  }

  async uploadPodcastBuffer(buffer: Buffer, podcastId: string, name: string, contentType: string): Promise<string> {
    const privateObjectDir = this.getPrivateObjectDir();
    const objectEntityPath = `${privateObjectDir}/podcasts/${podcastId}/${name}`;
    const { bucketName, objectName } = parseObjectPath(objectEntityPath);
    await writeBufferAbortable(objectStorageClient.bucket(bucketName).file(objectName), buffer, {
      resumable: buffer.length > 5 * 1024 * 1024,
      metadata: { contentType },
    });
    return `/objects/podcasts/${podcastId}/${name}`;
  }

  async downloadObjectToFile(objectPath: string, destination: string): Promise<void> {
    const file = await this.getObjectEntityFile(objectPath);
    await downloadFileAbortable(file, destination);
  }

  async uploadPodcastFile(sourcePath: string, podcastId: string, name: string, contentType: string): Promise<string> {
    const privateObjectDir = this.getPrivateObjectDir();
    const objectEntityPath = `${privateObjectDir}/podcasts/${podcastId}/${name}`;
    const { bucketName, objectName } = parseObjectPath(objectEntityPath);
    await uploadFileAbortable(objectStorageClient.bucket(bucketName).file(objectName), sourcePath, {
      resumable: true,
      metadata: { contentType },
    });
    return `/objects/podcasts/${podcastId}/${name}`;
  }

  normalizeObjectEntityPath(rawPath: string): string {
    if (!rawPath.startsWith("https://storage.googleapis.com/")) {
      return rawPath;
    }

    const url = new URL(rawPath);
    const rawObjectPath = url.pathname;

    let objectEntityDir = this.getPrivateObjectDir();
    if (!objectEntityDir.endsWith("/")) {
      objectEntityDir = `${objectEntityDir}/`;
    }

    if (!rawObjectPath.startsWith(objectEntityDir)) {
      return rawObjectPath;
    }

    const entityId = rawObjectPath.slice(objectEntityDir.length);
    return `/objects/${entityId}`;
  }

  async trySetObjectEntityAclPolicy(
    rawPath: string,
    aclPolicy: ObjectAclPolicy
  ): Promise<string> {
    const normalizedPath = this.normalizeObjectEntityPath(rawPath);
    if (!normalizedPath.startsWith("/")) {
      return normalizedPath;
    }

    const objectFile = await this.getObjectEntityFile(normalizedPath);
    await setObjectAclPolicy(objectFile, aclPolicy);
    return normalizedPath;
  }

  async canAccessObjectEntity({
    userId,
    objectFile,
    requestedPermission,
  }: {
    userId?: string;
    objectFile: File;
    requestedPermission?: ObjectPermission;
  }): Promise<boolean> {
    return canAccessObject({
      userId,
      objectFile,
      requestedPermission: requestedPermission ?? ObjectPermission.READ,
    });
  }
}

function parseObjectPath(path: string): {
  bucketName: string;
  objectName: string;
} {
  if (!path.startsWith("/")) {
    path = `/${path}`;
  }
  const pathParts = path.split("/");
  if (pathParts.length < 3) {
    throw new Error("Invalid path: must contain at least a bucket name");
  }

  const bucketName = pathParts[1];
  const objectName = pathParts.slice(2).join("/");

  return {
    bucketName,
    objectName,
  };
}

async function signObjectURL({
  bucketName,
  objectName,
  method,
  ttlSec,
}: {
  bucketName: string;
  objectName: string;
  method: "GET" | "PUT" | "DELETE" | "HEAD";
  ttlSec: number;
}): Promise<string> {
  const request = {
    bucket_name: bucketName,
    object_name: objectName,
    method,
    expires_at: new Date(Date.now() + ttlSec * 1000).toISOString(),
  };
  const response = await fetch(
    `${REPLIT_SIDECAR_ENDPOINT}/object-storage/signed-object-url`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(30_000),
    }
  );
  if (!response.ok) {
    throw new Error(
      `Failed to sign object URL, errorcode: ${response.status}, ` +
        `make sure you're running on Replit`
    );
  }

  const signedURL = ((await response.json()) as { signed_url: string }).signed_url;
  return signedURL;
}
