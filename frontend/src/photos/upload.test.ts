import { MAX_PHOTO_BYTES, PhotoTooLargeError, uploadPhoto, UnsupportedPhotoError } from "./upload";

vi.mock("../api/client", async (orig) => ({
  ...(await orig<typeof import("../api/client")>()),
  requestUpload: vi.fn(),
}));
import { requestUpload } from "../api/client";

const jpeg = new File(["jpeg"], "IMG_1.jpg", { type: "image/jpeg" });

test("puts the file to the pre-signed URL with the signed headers", async () => {
  const url = "http://192.168.1.50:9000/warranty-photos/uploads/7/x.jpg?X-Amz-Signature=s";
  vi.mocked(requestUpload).mockResolvedValue({ key: "uploads/7/x.jpg", url, headers: { "Content-Type": "image/jpeg" } });
  const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 200 }));
  await expect(uploadPhoto(jpeg)).resolves.toBe("uploads/7/x.jpg");
  expect(requestUpload).toHaveBeenCalledWith({ content_type: "image/jpeg", filename: "IMG_1.jpg" });
  expect(fetchMock).toHaveBeenCalledWith(url, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: jpeg });
});

test("rejects HEIC before asking for a URL", async () => {
  await expect(uploadPhoto(new File(["x"], "a.heic", { type: "image/heic" }))).rejects.toBeInstanceOf(
    UnsupportedPhotoError,
  );
  expect(requestUpload).not.toHaveBeenCalled();
});

test("rejects a photo over 30 MB before asking for a URL", async () => {
  const big = new File(["x"], "big.jpg", { type: "image/jpeg" });
  Object.defineProperty(big, "size", { value: MAX_PHOTO_BYTES + 1 });
  await expect(uploadPhoto(big)).rejects.toBeInstanceOf(PhotoTooLargeError);
  expect(requestUpload).not.toHaveBeenCalled();
});

test("accepts a photo of exactly 30 MB, as the backend does", async () => {
  const atCap = new File(["x"], "cap.jpg", { type: "image/jpeg" });
  Object.defineProperty(atCap, "size", { value: MAX_PHOTO_BYTES });
  vi.mocked(requestUpload).mockResolvedValue({ key: "uploads/7/cap.jpg", url: "http://s3", headers: {} });
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 200 }));
  await expect(uploadPhoto(atCap)).resolves.toBe("uploads/7/cap.jpg");
});

test("a storage rejection fails the upload", async () => {
  vi.mocked(requestUpload).mockResolvedValue({ key: "k", url: "http://s3", headers: {} });
  const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("denied", { status: 403 }));
  await expect(uploadPhoto(jpeg)).rejects.toThrow();
  // It got as far as storage: the rejection came from the 403, not from an earlier step.
  expect(fetchMock).toHaveBeenCalledOnce();
});
