// Rules for people adding their own photos to the image gallery.
export const MAX_LIBRARY_UPLOADS_PER_BATCH = 20;
export const MAX_LIBRARY_UPLOADS_PER_USER = 500;

const UPLOADED_IMAGE_PATH = /^\/objects\/uploads\/([^/]+)\/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$/i;

/** True for a JPG, PNG or WebP this user uploaded through /storage/uploads. */
export function isOwnUploadedImagePath(objectPath: string, userId: string): boolean {
  const m = UPLOADED_IMAGE_PATH.exec(objectPath);
  return !!m && m[1] === userId;
}
