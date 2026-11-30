import type { DraftPhoto } from "../intake/draft";

/** An uploaded damage photo, as a draft holds it. `over` replaces any of its fields. */
export const draftPhoto = (over: Partial<DraftPhoto> = {}): DraftPhoto => ({
  localId: "a",
  kind: "damage",
  status: "uploaded",
  key: "uploads/7/a.jpg",
  description: "Wheel RF",
  thumbnail: "data:a",
  originalFilename: "a.jpg",
  needsRepick: false,
  ...over,
});
