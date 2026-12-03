import type { ClaimPhoto } from "../api/types";
import { keepShownUrls } from "./photos";

const photo = (id: number, url: string, over = {}) => ({ id, url, excluded: false, ...over }) as ClaimPhoto;

// Design §9: every photo-list call signs fresh links, so taking them all would download every
// photo again on each check.
test("a photo already shown keeps its link, and takes everything else fresh", () => {
  const shown = [photo(1, "old-1")];
  const fresh = [photo(1, "new-1", { excluded: true })];
  expect(keepShownUrls(shown, fresh)).toEqual([photo(1, "old-1", { excluded: true })]);
});

test("a photo not shown yet takes its fresh link", () => {
  const shown = [photo(1, "old-1")];
  const fresh = [photo(1, "new-1"), photo(2, "new-2")];
  expect(keepShownUrls(shown, fresh)).toEqual([photo(1, "old-1"), photo(2, "new-2")]);
});

test("the first load takes every link", () => {
  expect(keepShownUrls(undefined, [photo(1, "new-1")])).toEqual([photo(1, "new-1")]);
});
