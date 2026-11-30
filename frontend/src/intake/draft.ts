// The claim a tech is filling in, saved on the phone so a reload doesn't lose it (design §8).
// It lives in localStorage, one entry per user, and is cleared after a successful submit.

import type { PhotoKind } from "../api/types";

export type PhotoStatus = "uploading" | "uploaded" | "failed";

export interface DraftPhoto {
  /** Made on the phone (newLocalId); identifies the photo until it has a storage key. */
  localId: string;
  kind: PhotoKind;
  status: PhotoStatus;
  /** The storage key, set once the upload succeeds. */
  key: string | null;
  /** A damage label, "" until one is picked. VIN and mileage photos keep "". */
  description: string;
  /** A small JPEG data URL (makeThumbnail), so the photo shows after a reload. */
  thumbnail: string;
  originalFilename: string;
  /** The picked file was lost in a reload, so Retry can't work: the tech must pick it again. */
  needsRepick: boolean;
}

export interface IntakeFields {
  warranty_company: string;
  customer_first_name: string;
  customer_last_name: string;
  customer_phone: string;
  customer_address: string;
  customer_city: string;
  customer_state: string;
  customer_zip: string;
  vin: string;
  vehicle_year: string;
  vehicle_make: string;
  vehicle_model: string;
  mileage: string;
  claim_number: string;
  contract_number: string;
}

export interface IntakeDraft {
  /** Bumped if the saved shape ever changes, so an old draft is dropped instead of misread. */
  version: 1;
  step: 1 | 2;
  fields: IntakeFields;
  photos: DraftPhoto[];
}

export function emptyDraft(): IntakeDraft {
  return {
    version: 1,
    step: 1,
    fields: {
      warranty_company: "",
      customer_first_name: "",
      customer_last_name: "",
      customer_phone: "",
      customer_address: "",
      customer_city: "",
      customer_state: "",
      customer_zip: "",
      vin: "",
      vehicle_year: "",
      vehicle_make: "",
      vehicle_model: "",
      mileage: "",
      claim_number: "",
      contract_number: "",
    },
    photos: [],
  };
}

/** One entry per user, so two techs sharing a phone never see each other's draft. */
export function draftKey(userId: number): string {
  return `warranty.intakeDraft.v1.user-${userId}`;
}

/**
 * The saved draft for this user, or null when there is none to use.
 * - No entry: null.
 * - JSON that won't parse, or a `version` other than 1: remove the entry, then null.
 * - Every photo without a key (still "uploading", or already "failed") comes back as
 *   status "failed" with `needsRepick: true`, because a reload lost its picked file (design §8).
 */
export function loadDraft(userId: number): IntakeDraft | null {
  const text = localStorage.getItem(draftKey(userId));
  if (text === null) return null;

  let draft: IntakeDraft;
  try {
    draft = JSON.parse(text);
  } catch {
    clearDraft(userId);
    return null;
  }
  if (draft?.version !== 1) {
    clearDraft(userId);
    return null;
  }

  return {
    ...draft,
    photos: draft.photos.map((p) =>
      p.key === null ? { ...p, status: "failed", needsRepick: true } : p,
    ),
  };
}

/** Saves the draft. If storage is full or blocked, the draft just isn't saved: typing never breaks. */
export function saveDraft(userId: number, draft: IntakeDraft): void {
  try {
    localStorage.setItem(draftKey(userId), JSON.stringify(draft));
  } catch {
    // Nothing useful to do: the tech can still finish and submit from what's on screen.
  }
}

export function clearDraft(userId: number): void {
  localStorage.removeItem(draftKey(userId));
}

let localIdCounter = 0;

/** A unique-enough id for a photo on this phone. crypto.randomUUID needs HTTPS, so it's out. */
export function newLocalId(): string {
  localIdCounter += 1;
  return `${localIdCounter}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
