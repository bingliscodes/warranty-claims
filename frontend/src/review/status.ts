import type { ClaimStatus } from "@/api/types";

/** How each status reads on screen: the list's filter and badges, and the claim page. */
export const STATUS_LABELS: Record<ClaimStatus, string> = {
  submitted: "Submitted",
  approved: "Approved",
  closed: "Closed",
};

export const STATUSES = Object.keys(STATUS_LABELS) as ClaimStatus[];
