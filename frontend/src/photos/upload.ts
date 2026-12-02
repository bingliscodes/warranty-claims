import { requestUpload } from "../api/client";

/** The photo types the backend accepts. The file input's `accept` uses the same list (Task 14). */
export const ALLOWED_PHOTO_TYPES = ["image/jpeg", "image/png"];

/** The largest photo the backend accepts: its `MAX_UPLOAD_BYTES` (30 MB). */
export const MAX_PHOTO_BYTES = 30_000_000;

/** A picked file over `MAX_PHOTO_BYTES`. Thrown before any request is made. */
export class PhotoTooLargeError extends Error {
  constructor() {
    super("Photos can be at most 30 MB");
    this.name = "PhotoTooLargeError";
  }
}

/** A picked file that isn't a JPEG or PNG. Thrown before any request is made. */
export class UnsupportedPhotoError extends Error {
  constructor() {
    super("Only JPEG and PNG photos can be uploaded");
    this.name = "UnsupportedPhotoError";
  }
}

/**
 * Uploads one photo straight to storage and resolves to its storage key.
 * 1. If `file.type` isn't allowed or file is too large, throw an error without making a request.
 * 2. Ask our API for an upload ticket (`requestUpload`).
 * 3. PUT the file to `ticket.url` with the ticket headers.
 * 4. If storage answers with a non-2xx status, throw. Otherwise resolve to `ticket.key`.
 */
export async function uploadPhoto(file: File): Promise<string> {
  if (!ALLOWED_PHOTO_TYPES.includes(file.type))
    throw new UnsupportedPhotoError();

  if (file.size > MAX_PHOTO_BYTES) throw new PhotoTooLargeError();

  const uploadTicket = await requestUpload({
    content_type: file.type,
    filename: file.name,
  });

  const res = await fetch(uploadTicket.url, {
    method: "PUT",
    headers: uploadTicket.headers,
    body: file,
  });

  if (!res.ok) throw new Error(`Upload failed (${res.status})`);

  return uploadTicket.key;
}
