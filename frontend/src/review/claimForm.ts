// The reviewer's claim form (design §9). It holds every field as a string, like the intake draft,
// so it reuses intake's rules (validateStep1, mileageError) and cleanup (toClaimCreate).

import type {
  ClaimDetail,
  ClaimFormData,
  ClaimStatus,
  ClaimUpdate,
} from "../api/types";
import { emptyDraft, type IntakeFields } from "../intake/draft";
import {
  mileageError,
  toClaimCreate,
  validateStep1,
  type Step1Errors,
} from "../intake/validate";

/** The saved claim as the form's strings: numbers become text, and null becomes "". */
export function claimToFields(claim: ClaimDetail): IntakeFields {
  const f = claim.form_data;
  return {
    warranty_company: claim.warranty_company,
    customer_first_name: claim.customer_first_name,
    customer_last_name: claim.customer_last_name,
    customer_phone: f.customer_phone,
    customer_address: f.customer_address,
    customer_city: f.customer_city,
    customer_state: f.customer_state,
    customer_zip: f.customer_zip,
    vin: claim.vin,
    vehicle_year: String(f.vehicle_year),
    vehicle_make: f.vehicle_make,
    vehicle_model: f.vehicle_model,
    mileage: f.mileage === null ? "" : String(f.mileage),
    claim_number: claim.claim_number ?? "",
    contract_number: f.contract_number ?? "",
  };
}

/** The form's problems: step 1's rules without the VIN photo, plus the mileage rule. */
export function formErrors(fields: IntakeFields): Step1Errors {
  const errors = validateStep1({ ...emptyDraft(), fields });
  delete errors.vin_photo; // the claim's VIN photo is already on the server
  const mileage = mileageError(fields.mileage);
  if (mileage) errors.mileage = mileage;
  return errors;
}

/**
 * What Save sends: only what differs from the saved claim (design §9), so two reviewers editing
 * different fields don't overwrite each other. Two fields inside form_data still can: it's sent
 * whole (accepted for v1)
 * - Clean the form up first with toClaimCreate (phone digits, state code, numbers, blank → null),
 *   so "+1 (608) 555-0134" and "6085550134" count as the same value.
 * - The columns (warranty_company, customer_first_name, customer_last_name, vin, claim_number)
 *   and `status`: include each one that differs from the claim's.
 * - form_data: if any one of its fields differs, include the whole cleaned-up form_data.
 * - Nothing differs: {}.
 */
export function changedFields(
  claim: ClaimDetail,
  fields: IntakeFields,
  status: ClaimStatus,
): Partial<ClaimUpdate> {
  const clean = toClaimCreate({ ...emptyDraft(), fields }, claim.submission_tz);

  const changes: Partial<ClaimUpdate> = {};
  for (const name of [
    "warranty_company",
    "customer_first_name",
    "customer_last_name",
    "vin",
  ] as const) {
    if (clean[name] !== claim[name]) changes[name] = clean[name];
  }

  if (clean.claim_number !== claim.claim_number)
    changes.claim_number = clean.claim_number;

  if (status !== claim.status) changes.status = status;

  const keys = Object.keys(clean.form_data) as (keyof ClaimFormData)[];
  if (keys.some((key) => clean.form_data[key] !== claim.form_data[key]))
    changes.form_data = clean.form_data;

  return changes;
}
