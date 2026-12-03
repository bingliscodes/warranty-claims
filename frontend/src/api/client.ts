import type {
  ClaimCreate,
  ClaimDetail,
  ClaimPage,
  ClaimPhoto,
  ClaimStatus,
  ClaimUpdate,
  FormOptions,
  Me,
  Message,
  PhotoRef,
  Role,
  UploadTicket,
  VinDecode,
} from "./types";

/** A non-2xx answer from the backend. `detail` is the `detail` field of FastAPI's error body. */
export class ApiError extends Error {
  status: number;
  detail: unknown;

  constructor(status: number, detail: unknown) {
    super(messageFrom(status, detail));
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

// FastAPI sends `detail` as a string for errors our routes raise ("Not signed in"), and as a list
// of {loc, msg, ...} for a 422 from request validation. The message is what a form's alert shows.
function messageFrom(status: number, detail: unknown): string {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const msgs = detail
      .map((item) => item?.msg)
      .filter((msg) => typeof msg === "string");
    if (msgs.length > 0) return msgs.join("; ");
  }
  return `Request failed (${status})`;
}

/**
 * Calls the backend. Every request in the app goes through here.
 * - `path` is relative (`/api/...`): same origin, so the session cookie goes along.
 * - `json`, when given, is sent as the body with a `Content-Type: application/json` header.
 * - A 204 resolves to `undefined`. Any other 2xx resolves to the parsed JSON body.
 * - Any other status throws `ApiError(status, detail)`, with `detail` taken from the body.
 */
export async function apiFetch<T>(
  path: string,
  options: { method?: string; json?: unknown } = {},
): Promise<T> {
  const hasBody = options.json !== undefined;
  const res = await fetch(path, {
    method: options.method ?? "GET",
    credentials: "same-origin",
    headers: hasBody ? { "Content-Type": "application/json" } : undefined,
    body: hasBody ? JSON.stringify(options.json) : undefined,
  });

  if (res.status === 204) return undefined as T;

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(res.status, body?.detail);
  }

  return (await res.json()) as T;
}

// Session calls (Task 3's /api/session and /api/me). Later tasks add their endpoints below.

export function createSession(body: {
  name: string;
  role: Role;
  email?: string | null;
}): Promise<Me> {
  return apiFetch<Me>("/api/session", { method: "POST", json: body });
}

export function endSession(): Promise<void> {
  return apiFetch<void>("/api/session", { method: "DELETE" });
}

export function getMe(): Promise<Me> {
  return apiFetch<Me>("/api/me");
}

export function updateMe(body: {
  name?: string;
  email?: string | null;
}): Promise<Me> {
  return apiFetch<Me>("/api/me", { method: "PATCH", json: body });
}

// Photo uploads (Task 4's /api/uploads).

/** Asks for a pre-signed upload ticket. The photo itself goes to `ticket.url`, not our API. */
export function requestUpload(body: {
  content_type: string;
  filename: string;
}): Promise<UploadTicket> {
  return apiFetch<UploadTicket>("/api/uploads", { method: "POST", json: body });
}

// Intake (Task 6's /api/claims and /api/options, Task 10's VIN lookup).

export function createClaim(body: ClaimCreate): Promise<ClaimDetail> {
  return apiFetch<ClaimDetail>("/api/claims", { method: "POST", json: body });
}

/** `vin` must already be normalized: the route answers 422 to anything else (design §8). */
export function decodeVin(vin: string): Promise<VinDecode> {
  return apiFetch<VinDecode>(`/api/vin/${encodeURIComponent(vin)}/decode`);
}

export function getOptions(): Promise<FormOptions> {
  return apiFetch<FormOptions>("/api/options");
}

export function listClaims(params: {
  q?: string;
  status?: ClaimStatus;
  page: number;
  limit?: number;
}): Promise<ClaimPage> {
  const query = new URLSearchParams();

  if (params.q) query.set("q", params.q);
  if (params.status) query.set("status", params.status);
  // Check if limit is undefined b/c 0 is falsy
  if (params.limit !== undefined) query.set("limit", String(params.limit));
  query.set("page", String(params.page));

  return apiFetch<ClaimPage>(`/api/claims?${query}`);
}

// One claim (Tasks 6-8): its fields, photos, chat and read state.

export function getClaim(id: number): Promise<ClaimDetail> {
  return apiFetch<ClaimDetail>(`/api/claims/${id}`);
}

/** Reviewers only. Send only what changed: a field left out keeps its value. */
export function updateClaim(
  id: number,
  body: Partial<ClaimUpdate>,
): Promise<ClaimDetail> {
  return apiFetch<ClaimDetail>(`/api/claims/${id}`, {
    method: "PATCH",
    json: body,
  });
}

/** VIN, then mileage, then damage photos, each oldest first. */
export function listPhotos(id: number): Promise<ClaimPhoto[]> {
  return apiFetch<ClaimPhoto[]>(`/api/claims/${id}/photos`);
}

/** The owning tech adds photos they already uploaded. Answers with just the new photos. */
export function addPhotos(
  id: number,
  photos: PhotoRef[],
): Promise<ClaimPhoto[]> {
  return apiFetch<ClaimPhoto[]>(`/api/claims/${id}/photos`, {
    method: "POST",
    json: { photos },
  });
}

/** Reviewers only: change a damage photo's label, or exclude or include a photo. */
export function updatePhoto(
  claimId: number,
  photoId: number,
  body: { description?: string; excluded?: boolean },
): Promise<ClaimPhoto> {
  return apiFetch<ClaimPhoto>(`/api/claims/${claimId}/photos/${photoId}`, {
    method: "PATCH",
    json: body,
  });
}

/** A link, not a fetch: the browser downloads the zip itself (reviewers only). */
export function exportPhotosUrl(id: number): string {
  return `/api/claims/${id}/photos/export`;
}

/** The thread's messages after `afterId` (0 for all), oldest first. */
export function listMessages(id: number, afterId = 0): Promise<Message[]> {
  return apiFetch<Message[]>(
    `/api/claims/${id}/conversations?after_id=${afterId}`,
  );
}

export function postMessage(id: number, contents: string): Promise<Message> {
  return apiFetch<Message>(`/api/claims/${id}/conversations`, {
    method: "POST",
    json: { contents },
  });
}

/** Bookmarks the claim's newest message and photo as seen by this user (design §10). */
export function markRead(id: number): Promise<void> {
  return apiFetch<void>(`/api/claims/${id}/read`, { method: "POST" });
}
