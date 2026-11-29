import { describe, expect, it } from "vitest";
import { isOwnUploadedImagePath } from "./imageLibraryUploads.js";

const id = "0f8fad5b-d9cb-469f-a165-70867728950e";

describe("isOwnUploadedImagePath", () => {
  it("accepts the user's own image uploads", () => {
    expect(isOwnUploadedImagePath(`/objects/uploads/u1/${id}.jpg`, "u1")).toBe(true);
    expect(isOwnUploadedImagePath(`/objects/uploads/u1/${id}.webp`, "u1")).toBe(true);
  });
  it("rejects other users, other folders and non-images", () => {
    expect(isOwnUploadedImagePath(`/objects/uploads/u2/${id}.jpg`, "u1")).toBe(false);
    expect(isOwnUploadedImagePath(`/objects/image-packs/x/1.jpg`, "u1")).toBe(false);
    expect(isOwnUploadedImagePath(`/objects/uploads/u1/${id}.mp3`, "u1")).toBe(false);
    expect(isOwnUploadedImagePath(`/objects/uploads/u1/../u2/${id}.jpg`, "u1")).toBe(false);
  });
});
