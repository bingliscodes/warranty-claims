import { draftPhoto as photo } from "../test/fixtures";
import { clearDraft, draftKey, emptyDraft, loadDraft, saveDraft } from "./draft";

test("round-trips per user", () => {
  const draft = { ...emptyDraft(), step: 2 as const };
  draft.fields.customer_last_name = "Smith";
  saveDraft(7, draft);
  expect(loadDraft(7)).toEqual(draft);
  expect(loadDraft(8)).toBeNull();
  clearDraft(7);
  expect(loadDraft(7)).toBeNull();
});

test.each([
  ["JSON that won't parse", "{not json"],
  ["another version", JSON.stringify({ ...emptyDraft(), version: 2 })],
  ["JSON null", "null"],
])("a draft with %s is discarded", (_, saved) => {
  localStorage.setItem(draftKey(7), saved);
  expect(loadDraft(7)).toBeNull();
  expect(localStorage.getItem(draftKey(7))).toBeNull();
});

test("after a reload, every photo without a key has to be picked again", () => {
  saveDraft(7, {
    ...emptyDraft(),
    photos: [
      photo({}),
      photo({ localId: "b", status: "uploading", key: null }),
      photo({ localId: "c", status: "failed", key: null }),
    ],
  });
  const [a, b, c] = loadDraft(7)!.photos;
  expect(a).toMatchObject({ status: "uploaded", needsRepick: false });
  expect(b).toMatchObject({ status: "failed", needsRepick: true, key: null });
  expect(c).toMatchObject({ status: "failed", needsRepick: true, key: null });
});

test("full storage does not throw", () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("full", "QuotaExceededError");
  });
  expect(() => saveDraft(7, emptyDraft())).not.toThrow();
});
