// The intake form's rules, checked on the phone before Next and Submit. They mirror the
// backend's (ClaimCreate in backend/app/claims/schemas.py), which checks them again at submit:
// these are here so the tech sees a problem next to the field instead of a failed submit.

import type { ClaimCreate, PhotoRef } from "../api/types";
import { toStateCode } from "../lib/usStates";
import { isValidVin, normalizeVin } from "../lib/vin";
import type { DraftPhoto, IntakeDraft, IntakeFields } from "./draft";

/** Step 1's errors: one message per field that has a problem, and none for a field that's fine. */
export type Step1Errors = Partial<
  Record<keyof IntakeFields | "vin_photo", string>
>;

/**
 * The phone number's 10 digits: "+1 (608) 555-0134" → "6085550134" (design §7).
 * Keep only the digits; if that leaves 11 digits starting with 1, drop the 1 (it's the country
 * code). Anything else is returned as its digits, for the caller to judge.
 * The backend's `_phone_digits` does the same.
 */
function phoneDigits(raw: string): string {
  const cleanedDigits = raw.replace(/\D/g, "");
  if (cleanedDigits.length === 11 && cleanedDigits.startsWith("1"))
    return cleanedDigits.slice(1);
  return cleanedDigits;
}

/**
 * Step 1, checked when the tech taps Next.
 * - Required, and `Required` when blank (empty, or only spaces): warranty_company,
 *   customer_first_name, customer_last_name, customer_phone, customer_address, customer_city,
 *   customer_state, customer_zip, vin, vehicle_year, vehicle_make, vehicle_model.
 * - A filled field is then checked for its shape:
 *   - customer_phone: 10 digits once phoneDigits has run.  → "Enter a 10-digit phone number"
 *   - customer_zip: exactly 5 digits.                       → "Enter a 5-digit ZIP"
 *   - vehicle_year: 4 digits, from 1900 to this year + 2.   → "Enter a year from 1900 to {max}"
 *   - vin: isValidVin(normalizeVin(vin)).                   → "A VIN is 17 letters and digits, without I, O or Q"
 *   - customer_state: toStateCode accepts it.               → "Pick a state from the list"
 * - vin_photo: the draft has a VIN photo with status "uploaded".
 *                                                         → "Add a VIN photo and let it finish uploading"
 * claim_number, contract_number and mileage are optional, so step 1 never reports them.
 */
export function validateStep1(draft: IntakeDraft): Step1Errors {
  const errors: Step1Errors = {};
  const REQUIRED: (keyof IntakeFields)[] = [
    "warranty_company",
    "customer_first_name",
    "customer_last_name",
    "customer_phone",
    "customer_address",
    "customer_city",
    "customer_state",
    "customer_zip",
    "vin",
    "vehicle_year",
    "vehicle_make",
    "vehicle_model",
  ];
  for (const name of REQUIRED) {
    if (draft.fields[name].trim() === "") errors[name] = "Required";
  }
  if (
    !errors.customer_phone &&
    phoneDigits(draft.fields["customer_phone"]).length !== 10
  )
    errors.customer_phone = "Enter a 10-digit phone number";
  if (!errors.customer_zip && !/^\d{5}$/.test(draft.fields["customer_zip"]))
    errors.customer_zip = "Enter a 5-digit ZIP";
  const maxYear = new Date().getFullYear() + 2;

  if (
    !errors.vehicle_year &&
    (!/^\d{4}$/.test(draft.fields["vehicle_year"]) ||
      Number(draft.fields.vehicle_year) < 1900 ||
      Number(draft.fields.vehicle_year) > maxYear)
  )
    errors.vehicle_year = `Enter a year from 1900 to ${maxYear}`;
  if (!errors.vin && !isValidVin(normalizeVin(draft.fields["vin"])))
    errors.vin = "A VIN is 17 letters and digits, without I, O or Q";
  if (!errors.customer_state && !toStateCode(draft.fields["customer_state"]))
    errors.customer_state = "Pick a state from the list";

  const hasVinPhoto = draft.photos.some(
    (p) => p.kind === "vin" && p.status === "uploaded",
  );
  if (!hasVinPhoto)
    errors.vin_photo = "Add a VIN photo and let it finish uploading";
  return errors;
}

/**
 * The mileage rule, shared by step 2 and the reviewer's form (Task 16). Mileage is optional, so
 * blank is fine; otherwise it must be digits only, up to 2,000,000. The backend checks it too.
 */
export function mileageError(raw: string): string | undefined {
  const mileage = raw.trim();
  if (mileage === "") return undefined;
  if (!/^\d+$/.test(mileage) || Number(mileage) > 2_000_000)
    return "Mileage must be a whole number up to 2,000,000";
  return undefined;
}

/**
 * The problems with a list of picked photos, shared by intake's Submit and "add photos"' Send
 * (design §8, §9): a damage photo without a label, a photo still uploading, a photo that failed.
 * Messages in that order, as validateStep2 lists them today.
 */
export function photoProblems(photos: DraftPhoto[]): string[] {
  const problems: string[] = [];

  const hasMissingDescription = photos
    .filter((p) => p.kind === "damage")
    .some((p) => p.description.trim() === "");
  const hasUploading = photos.some((p) => p.status === "uploading");
  const hasFailed = photos.some((p) => p.status === "failed");

  if (hasMissingDescription)
    problems.push("Pick a description for every damage photo");
  if (hasUploading) problems.push("Wait for photos to finish uploading");
  if (hasFailed)
    problems.push("Retry, pick again, or remove the photos that failed");

  return problems;
}

/**
 * Step 2: everything still missing before Submit, as messages. Empty means ready to submit.
 * - No damage photo.                                  → "Add at least one damage photo"
 * - A damage photo whose description is blank.        → "Pick a description for every damage photo"
 * - Any photo (any kind) still "uploading".           → "Wait for photos to finish uploading"
 * - Any photo (any kind) "failed".                    → "Retry, pick again, or remove the photos that failed"
 * - mileage typed but not digits only, or over 2,000,000.
 *                                                     → "Mileage must be a whole number up to 2,000,000"
 * Each message appears at most once, however many photos break its rule.
 */
export function validateStep2(draft: IntakeDraft): string[] {
  const problems: string[] = [];

  const damagePhotos = draft.photos.filter((p) => p.kind === "damage");
  const hasNoDamagePhoto = damagePhotos.length === 0;
  const mileageProblem = mileageError(draft.fields.mileage);

  if (hasNoDamagePhoto) problems.push("Add at least one damage photo");
  problems.push(...photoProblems(draft.photos));
  if (mileageProblem) problems.push(mileageProblem);

  return problems;
}

/**
 * The POST /api/claims body for a draft that passed both steps.
 * - vin: normalizeVin. customer_phone: phoneDigits. customer_state: its code (toStateCode).
 * - vehicle_year and mileage: numbers. mileage, claim_number and contract_number: null when blank.
 * - photos: every uploaded photo, as { key, kind, description, original_filename }.
 *   description is set only for damage photos, and null for the VIN and mileage photos.
 * - submission_tz: `timeZone`, the phone's time zone (the caller passes it in, so tests can).
 */
export function toClaimCreate(
  draft: IntakeDraft,
  timeZone: string,
): ClaimCreate {
  const claim: ClaimCreate = {
    warranty_company: draft.fields.warranty_company,
    customer_first_name: draft.fields.customer_first_name,
    customer_last_name: draft.fields.customer_last_name,
    vin: normalizeVin(draft.fields.vin),
    claim_number:
      draft.fields.claim_number.trim() === ""
        ? null
        : draft.fields.claim_number,
    submission_tz: timeZone,
    form_data: {
      customer_phone: phoneDigits(draft.fields.customer_phone),
      customer_address: draft.fields.customer_address,
      customer_city: draft.fields.customer_city,
      customer_state: toStateCode(draft.fields.customer_state)!,
      customer_zip: draft.fields.customer_zip,
      vehicle_year: Number(draft.fields.vehicle_year),
      vehicle_make: draft.fields.vehicle_make,
      vehicle_model: draft.fields.vehicle_model,
      mileage:
        draft.fields.mileage.trim() === ""
          ? null
          : Number(draft.fields.mileage),
      contract_number:
        draft.fields.contract_number.trim() === ""
          ? null
          : draft.fields.contract_number,
    },
    photos: draft.photos.filter((p) => p.status === "uploaded").map(toPhotoRef),
  };

  return claim;
}

/**
 * An uploaded photo as the API takes it (`PhotoRef`), on submit and in "add photos".
 * description is set only for damage photos, and null for the VIN and mileage photos.
 */
export function toPhotoRef(photo: DraftPhoto): PhotoRef {
  return {
    key: photo.key!,
    kind: photo.kind,
    description: photo.kind === "damage" ? photo.description : null,
    original_filename: photo.originalFilename,
  };
}
