import { act, renderHook, waitFor } from "@testing-library/react";
import { draftPhoto } from "../test/fixtures";
import { emptyDraft, loadDraft, saveDraft } from "./draft";
import { useIntakeDraft } from "./useIntakeDraft";

vi.mock("../photos/upload", () => ({ uploadPhoto: vi.fn() }));
vi.mock("../photos/image", () => ({ makeThumbnail: vi.fn(async () => "data:thumb") }));
import { uploadPhoto } from "../photos/upload";

const jpeg = (name = "a.jpg") => new File(["x"], name, { type: "image/jpeg" });

test("uploads a photo and saves it in the draft", async () => {
  vi.mocked(uploadPhoto).mockResolvedValue("uploads/7/a.jpg");
  const { result } = renderHook(() => useIntakeDraft(7));
  const added = await act(() => result.current.addPhoto(jpeg(), "damage"));
  expect(added).toMatchObject({ status: "uploaded", key: "uploads/7/a.jpg" });
  expect(result.current.draft.photos[0]).toMatchObject({
    status: "uploaded",
    key: "uploads/7/a.jpg",
    thumbnail: "data:thumb",
  });
  expect(loadDraft(7)!.photos[0].key).toBe("uploads/7/a.jpg");
});

test("a description picked during the upload survives it", async () => {
  let finishUpload!: (key: string) => void;
  vi.mocked(uploadPhoto).mockReturnValue(new Promise((resolve) => (finishUpload = resolve)));
  const { result } = renderHook(() => useIntakeDraft(7));
  let adding!: Promise<unknown>;
  act(() => {
    adding = result.current.addPhoto(jpeg(), "damage");
  });
  await waitFor(() => expect(result.current.draft.photos).toHaveLength(1));
  act(() => result.current.setDescription(result.current.draft.photos[0].localId, "Roof Rails"));
  await act(async () => {
    finishUpload("uploads/7/a.jpg");
    await adding;
  });
  expect(result.current.draft.photos[0]).toMatchObject({ status: "uploaded", description: "Roof Rails" });
});

test("a failed upload can be retried", async () => {
  vi.mocked(uploadPhoto)
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce("uploads/7/a.jpg");
  const { result } = renderHook(() => useIntakeDraft(7));
  await act(() => result.current.addPhoto(jpeg(), "damage"));
  expect(result.current.draft.photos[0].status).toBe("failed");
  await act(() => result.current.retryPhoto(result.current.draft.photos[0].localId));
  expect(result.current.draft.photos[0].status).toBe("uploaded");
});

test("a new VIN photo replaces only the old VIN photo", async () => {
  vi.mocked(uploadPhoto)
    .mockResolvedValueOnce("uploads/7/1.jpg")
    .mockResolvedValueOnce("uploads/7/d.jpg")
    .mockResolvedValueOnce("uploads/7/m.jpg")
    .mockResolvedValueOnce("uploads/7/2.jpg");
  const { result } = renderHook(() => useIntakeDraft(7));
  await act(() => result.current.addPhoto(jpeg("1.jpg"), "vin"));
  await act(() => result.current.addPhoto(jpeg("d.jpg"), "damage"));
  await act(() => result.current.addPhoto(jpeg("m.jpg"), "mileage"));
  await act(() => result.current.addPhoto(jpeg("2.jpg"), "vin"));
  expect(result.current.draft.photos.map((p) => p.key)).toEqual([
    "uploads/7/d.jpg",
    "uploads/7/m.jpg",
    "uploads/7/2.jpg",
  ]);
});

test("picking again after a reload keeps the photo's place and description", async () => {
  saveDraft(7, {
    ...emptyDraft(),
    photos: [
      draftPhoto({ localId: "a", status: "uploading", key: null, description: "Door Edges" }),
      draftPhoto({ localId: "b", key: "uploads/7/b.jpg" }),
    ],
  });
  vi.mocked(uploadPhoto).mockResolvedValue("uploads/7/new.jpg");
  const { result } = renderHook(() => useIntakeDraft(7));
  await act(() => result.current.repickPhoto("a", jpeg("new.jpg")));
  expect(result.current.draft.photos.map((p) => p.localId)).toEqual(["a", "b"]);
  expect(result.current.draft.photos[0]).toMatchObject({
    status: "uploaded",
    key: "uploads/7/new.jpg",
    description: "Door Edges",
    originalFilename: "new.jpg",
    thumbnail: "data:thumb",
    needsRepick: false,
  });
});

// OCR and the VIN lookup answer seconds later (design §8). A value the tech typed meanwhile must
// win, so the fill has to read the draft as it is now, not as it was when the fill was set up.
test("fillEmptyFields fills only blank fields, as they are right now", () => {
  const { result } = renderHook(() => useIntakeDraft(7));
  act(() => {
    result.current.setField("vehicle_make", "Honda");
    result.current.setField("vehicle_model", " ");
    result.current.fillEmptyFields({ vehicle_make: "HONDA", vehicle_model: "Civic", vehicle_year: "2024" });
  });
  expect(result.current.draft.fields).toMatchObject({
    vehicle_make: "Honda",
    vehicle_model: "Civic",
    vehicle_year: "2024",
  });
});
