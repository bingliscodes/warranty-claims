import { requestUpload } from "../api/client";

/** The photo types the backend accepts. The file input's `accept` uses the same list (Task 14). */
export const ALLOWED_PHOTO_TYPES = ["image/jpeg", "image/png"];

/** A picked file that isn't a JPEG or PNG. Thrown before any request is made. */
export class UnsupportedPhotoError extends Error {
  constructor() {
    super("Only JPEG and PNG photos can be uploaded");
    this.name = "UnsupportedPhotoError";
  }
}

/**
 * Uploads one photo straight to storage and resolves to its storage key.
 * 1. If `file.type` isn't allowed, throw `UnsupportedPhotoError`, without making a request.
 * 2. Ask our API for an upload ticket (`requestUpload`).
 * 3. POST a `FormData` to `ticket.url`: every `ticket.fields` entry in order, then the file last.
 * 4. If storage answers with a non-2xx status, throw. Otherwise resolve to `ticket.key`.
 */
export async function uploadPhoto(file: File): Promise<string> {
  if (!ALLOWED_PHOTO_TYPES.includes(file.type))
    throw new UnsupportedPhotoError();

  // 2. Get upload ticket
  const uploadTicket = await requestUpload({
    content_type: file.type,
    filename: file.name,
  });

  const form = new FormData();

  for (const [name, value] of Object.entries(uploadTicket.fields)) {
    form.append(name, value);
  }
  form.append("file", file);

  const res = await fetch(uploadTicket.url, { method: "POST", body: form });

  if (!res.ok) throw new Error(`Upload failed (${res.status})`);

  return uploadTicket.key;
}
