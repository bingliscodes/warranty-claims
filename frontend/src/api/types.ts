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

/** Permission to POST one photo straight to storage. `key` is where it will land. */
export interface UploadTicket {
  key: string;
  url: string;
  fields: Record<string, string>;
}
