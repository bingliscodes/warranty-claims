import type {
  ClaimCreate,
  ClaimDetail,
  ClaimPage,
  ClaimStatus,
  FormOptions,
  Me,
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
