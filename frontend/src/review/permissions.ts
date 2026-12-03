import type { Me, ClaimDetail, ClaimPhoto } from "../api/types";

/** What the signed-in user can do on a claim's page. Each panel reads one of these. */
export interface Permissions {
  /** Edit every field and the status. Otherwise the fields are read-only. */
  editClaim: boolean;
  /** Pick a damage photo's label, and exclude or include any photo. Otherwise photos are view-only. */
  editPhotos: boolean;
  /** See the "Download all photos" link. */
  exportPhotos: boolean;
  /** See "Add photos". */
  addPhotos: boolean;
  /** Get the "Add mileage photo" picker inside "Add photos". */
  addMileagePhoto: boolean;
}

/**
 * Who can do what on a claim's page (design §5, §9, §12). The rules live in one place, and the
 * backend enforces each of them again: these only decide what's shown.
 * - editClaim: reviewers only. Techs see the claim read-only.
 * - editPhotos: reviewers only (design §9, §12).
 * - exportPhotos: reviewers only (design §12).
 * - addPhotos: the tech who owns the claim, while it isn't Closed (design §9).
 * - addMileagePhoto: when addPhotos, and only while the claim has no mileage photo (design §9).
 */
export function permissions(
  me: Me,
  claim: ClaimDetail,
  photos: ClaimPhoto[],
): Permissions {
  const isReviewer = me.role === "reviewer";
  const isOwner = me.id === claim.owner.id;
  const claimIsOpen = claim.status !== "closed";
  const hasMileagePhoto = photos.some((p) => p.kind === "mileage");

  return {
    editClaim: isReviewer,
    editPhotos: isReviewer,
    exportPhotos: isReviewer,
    addPhotos: isOwner && claimIsOpen,
    addMileagePhoto: isOwner && claimIsOpen && !hasMileagePhoto,
  };
}
