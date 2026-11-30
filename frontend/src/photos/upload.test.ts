import { uploadPhoto, UnsupportedPhotoError } from "./upload";

vi.mock("../api/client", async (orig) => ({
  ...(await orig<typeof import("../api/client")>()),
  requestUpload: vi.fn(),
}));
import { requestUpload } from "../api/client";

const jpeg = new File(["jpeg"], "IMG_1.jpg", { type: "image/jpeg" });

test("posts the fields, then the file, to the pre-signed URL", async () => {
  vi.mocked(requestUpload).mockResolvedValue({
    key: "uploads/7/x.jpg",
    url: "http://192.168.1.50:9000/warranty-photos",
    fields: { key: "uploads/7/x.jpg", "Content-Type": "image/jpeg", policy: "p" },
  });
  const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 204 }));
  await expect(uploadPhoto(jpeg)).resolves.toBe("uploads/7/x.jpg");
  expect(requestUpload).toHaveBeenCalledWith({ content_type: "image/jpeg", filename: "IMG_1.jpg" });
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe("http://192.168.1.50:9000/warranty-photos");
  expect([...(init!.body as FormData).keys()]).toEqual(["key", "Content-Type", "policy", "file"]);
});

test("rejects HEIC before asking for a URL", async () => {
  await expect(uploadPhoto(new File(["x"], "a.heic", { type: "image/heic" }))).rejects.toBeInstanceOf(
    UnsupportedPhotoError,
  );
  expect(requestUpload).not.toHaveBeenCalled();
});

test("a storage rejection fails the upload", async () => {
  vi.mocked(requestUpload).mockResolvedValue({ key: "k", url: "http://s3", fields: {} });
  const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("denied", { status: 403 }));
  await expect(uploadPhoto(jpeg)).rejects.toThrow();
  // It got as far as storage: the rejection came from the 403, not from an earlier step.
  expect(fetchMock).toHaveBeenCalledOnce();
});
