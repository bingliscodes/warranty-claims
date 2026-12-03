import type { ClaimPhoto } from "../api/types";

/**
 * The photo list to show after a new answer from the server (design §9): `fresh`, except that a
 * photo already on screen keeps the link it's shown with.
 * - Every photo-list call signs a fresh link for each photo, so the same photo gets a different
 *   URL each time. Taking those would make the browser download every full-size photo again.
 * - `shown` is the list on screen now; undefined on the first load, before anything is shown.
 * - Everything else (description, excluded, a new photo) comes from `fresh`.
 */
export function keepShownUrls(
  shown: ClaimPhoto[] | undefined,
  fresh: ClaimPhoto[],
): ClaimPhoto[] {
  return fresh.map((photo) => {
    const old = shown?.find((p) => p.id === photo.id);
    if (old) return { ...photo, url: old.url };
    return photo;
  });
}
