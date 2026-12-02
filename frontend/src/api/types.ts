// Shapes the backend sends and accepts. Field names match the backend (snake_case).

export type Role = "tech" | "reviewer";

export interface Me {
  id: number;
  name: string;
  role: Role;
  email: string | null;
}

// Photos (Task 4's POST /api/uploads, and the kinds a claim's photos come in).

export type PhotoKind = "vin" | "mileage" | "damage";

/**
 * Permission to PUT one photo straight to storage. `key` is where it will land. Send
 * `headers` with the PUT exactly as given: they're part of the URL's signature.
 */
export interface UploadTicket {
  key: string;
  url: string;
  headers: Record<string, string>;
}

// Claims (Task 6's POST /api/claims and the claim it answers with).

export type ClaimStatus = "submitted" | "approved" | "closed";

/** The fields stored in the claim's `form_data` (design §7). */
export interface ClaimFormData {
  customer_phone: string;
  customer_address: string;
  customer_city: string;
  customer_state: string;
  customer_zip: string;
  vehicle_year: number;
  vehicle_make: string;
  vehicle_model: string;
  mileage: number | null;
  contract_number: string | null;
}

/** A photo the phone already uploaded. Only damage photos carry a description. */
export interface PhotoRef {
  key: string;
  kind: PhotoKind;
  description: string | null;
  original_filename: string | null;
}

export interface ClaimCreate {
  warranty_company: string;
  customer_first_name: string;
  customer_last_name: string;
  vin: string;
  claim_number: string | null;
  submission_tz: string;
  form_data: ClaimFormData;
  photos: PhotoRef[];
}

export interface UserBrief {
  id: number;
  name: string;
  role: Role;
}

/** One row of the claims list (Task 6's GET /api/claims). `unread` follows design §10. */
export interface ClaimSummary {
  id: number;
  status: ClaimStatus;
  created_at: string;
  warranty_company: string;
  customer_first_name: string;
  customer_last_name: string;
  vin: string;
  claim_number: string | null;
  owner: UserBrief;
  unread: boolean;
}

/** One page of the claims list. `total` counts every match, not just this page. */
export interface ClaimPage {
  items: ClaimSummary[];
  total: number;
  page: number;
  limit: number;
}

export interface ClaimDetail extends ClaimSummary {
  updated_at: string;
  form_data: ClaimFormData;
  submission_tz: string;
}

/** The intake form's lists (GET /api/options). The phone filters the company names itself. */
export interface FormOptions {
  damage_labels: string[];
  warranty_companies: string[];
}

/** Task 10's VIN lookup. An unknown VIN comes back with all three null. */
export interface VinDecode {
  year: number | null;
  make: string | null;
  model: string | null;
}
