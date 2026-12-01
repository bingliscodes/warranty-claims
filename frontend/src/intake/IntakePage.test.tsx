import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import type { VinDecode } from "../api/types";
import { CANT_OPEN_PHOTO } from "../components/PhotoSlot";
import { filledDraft } from "../test/fixtures";
import { renderWithProviders } from "../test/render";
import { loadDraft, saveDraft } from "./draft";
import IntakePage from "./IntakePage";

vi.mock("../api/client", async (orig) => ({
  ...(await orig<typeof import("../api/client")>()),
  getMe: vi.fn(),
  createClaim: vi.fn(),
  decodeVin: vi.fn(),
  getOptions: vi.fn(async () => ({
    damage_labels: ["Wheel RF", "Wheel LF", "Wheel LR", "Wheel RR"],
    warranty_companies: ["Assurant"],
  })),
}));
// Finds no barcode unless a test says otherwise.
vi.mock("../barcode/zxing", () => ({ readBarcodeTexts: vi.fn(async () => []) }));
vi.mock("../ocr/tesseract", () => ({ recognizeText: vi.fn() }));
vi.mock("../photos/image", () => ({
  makeThumbnail: vi.fn(async () => "data:thumb"),
  downscaleForOcr: vi.fn(async (f: Blob) => f),
}));
vi.mock("../photos/upload", async (orig) => ({
  ...(await orig<typeof import("../photos/upload")>()),
  uploadPhoto: vi.fn(),
}));
import { ApiError, createClaim, decodeVin, getMe } from "../api/client";
import { readBarcodeTexts } from "../barcode/zxing";
import { recognizeText } from "../ocr/tesseract";
import { makeThumbnail } from "../photos/image";
import { uploadPhoto } from "../photos/upload";

const jpeg = (name: string) => new File(["x"], name, { type: "image/jpeg" });

function renderIntake() {
  vi.mocked(getMe).mockResolvedValue({ id: 7, name: "Tess", role: "tech", email: null });
  renderWithProviders(
    <Routes>
      <Route path="/intake" element={<IntakePage />} />
      <Route path="/claims/:id" element={<p>claim page</p>} />
    </Routes>,
    { route: "/intake" },
  );
}

test("Next shows errors until step 1 is valid", async () => {
  renderIntake();
  await userEvent.click(await screen.findByRole("button", { name: /next/i }));
  expect(screen.getAllByText(/required/i).length).toBeGreaterThan(0);
  expect(screen.queryByRole("heading", { name: /photos/i })).toBeNull();
});

test("Next focuses the first bad field, and moves on once it's fixed", async () => {
  saveDraft(7, filledDraft({ customer_city: "" }));
  renderIntake();
  await userEvent.click(await screen.findByRole("button", { name: /next/i }));
  expect(screen.getByLabelText(/^city/i)).toHaveFocus();
  expect(screen.getByText("Required")).toBeInTheDocument();

  await userEvent.type(screen.getByLabelText(/^city/i), "Cary");
  expect(screen.queryByText("Required")).toBeNull(); // errors follow the fields after the first Next
  await userEvent.click(screen.getByRole("button", { name: /next/i }));
  expect(await screen.findByRole("heading", { name: /photos/i })).toBeInTheDocument();
});

test("VIN photo fills the VIN, then year/make/model, without overwriting typed values", async () => {
  vi.mocked(uploadPhoto).mockResolvedValue("uploads/7/vin.jpg");
  vi.mocked(readBarcodeTexts).mockResolvedValue(["1M8GDM9AXKP042788"]);
  vi.mocked(decodeVin).mockResolvedValue({ year: 2024, make: "HONDA", model: "Civic" });
  renderIntake();
  await userEvent.type(await screen.findByLabelText(/^make/i), "Honda");
  await userEvent.upload(screen.getByLabelText(/vin photo/i), jpeg("vin.jpg"));
  expect(await screen.findByDisplayValue("1M8GDM9AXKP042788")).toBeInTheDocument();
  await waitFor(() => expect(screen.getByLabelText(/^year/i)).toHaveValue("2024"));
  expect(screen.getByLabelText(/^make/i)).toHaveValue("Honda");
  expect(screen.getByLabelText(/^model/i)).toHaveValue("Civic");
  expect(decodeVin).toHaveBeenCalledWith("1M8GDM9AXKP042788");
});

test("an unreadable VIN photo and a failed lookup leave the fields editable", async () => {
  vi.mocked(uploadPhoto).mockResolvedValue("uploads/7/vin.jpg");
  vi.mocked(decodeVin).mockRejectedValue(new ApiError(503, "VIN lookup unavailable"));
  renderIntake();
  await userEvent.upload(await screen.findByLabelText(/vin photo/i), jpeg("vin.jpg"));
  await userEvent.type(screen.getByLabelText(/^vin$/i), "1M8GDM9AXKP042788");
  await waitFor(() => expect(decodeVin).toHaveBeenCalled());
  await userEvent.type(screen.getByLabelText(/^year/i), "2024");
  expect(screen.getByLabelText(/^year/i)).toHaveValue("2024");
  expect(screen.queryByText(/vin lookup unavailable/i)).toBeNull();
});

// Design §8: a photo read that finds nothing says so, while the field is still empty. The VIN is
// read from its barcode only: OCR took about 1.5 minutes on the phone to find nothing.
test("a VIN photo that can't be read says so until the VIN is typed", async () => {
  vi.mocked(uploadPhoto).mockResolvedValue("uploads/7/vin.jpg");
  renderIntake(); // the barcode mock finds nothing by default
  await userEvent.upload(await screen.findByLabelText(/vin photo/i), jpeg("vin.jpg"));
  expect(await screen.findByText(/couldn't read the vin/i)).toBeInTheDocument();
  expect(recognizeText).not.toHaveBeenCalled();
  await userEvent.type(screen.getByLabelText(/^vin$/i), "1");
  expect(screen.queryByText(/couldn't read the vin/i)).toBeNull();
});

// The tech replaces the VIN photo while the old one is still being read. The old photo's answer
// arrives late and must change nothing: the new photo is the one being read now.
test("a read from a VIN photo that was replaced changes nothing", async () => {
  vi.mocked(uploadPhoto).mockResolvedValue("uploads/7/vin.jpg");
  let answerOldPhoto!: (texts: string[]) => void;
  vi.mocked(readBarcodeTexts)
    .mockReturnValueOnce(new Promise((resolve) => (answerOldPhoto = resolve)))
    .mockReturnValueOnce(new Promise(() => {})); // the new photo is still being read
  renderIntake();
  const picker = await screen.findByLabelText(/vin photo/i);
  await userEvent.upload(picker, jpeg("old.jpg"));
  await waitFor(() => expect(readBarcodeTexts).toHaveBeenCalledTimes(1));
  await userEvent.upload(picker, jpeg("new.jpg"));
  await waitFor(() => expect(readBarcodeTexts).toHaveBeenCalledTimes(2));

  await act(async () => answerOldPhoto(["1M8GDM9AXKP042788"]));
  expect(screen.getByLabelText(/^vin$/i)).toHaveValue("");
  expect(screen.getByText(/reading the vin/i)).toBeInTheDocument();
});

// The tech corrects the VIN while the lookup for the old one is still running. The old VIN's answer
// arrives late and must be dropped: it describes a different vehicle (design §8). The corrected
// VIN's own lookup, held open here, is what fills the fields in real use.
test("a lookup that answers after the VIN changed fills nothing", async () => {
  let answerOldVin!: (answer: VinDecode) => void;
  vi.mocked(decodeVin).mockImplementation((vin) =>
    vin === "1M8GDM9AXKP042788"
      ? new Promise((resolve) => (answerOldVin = resolve))
      : new Promise(() => {}),
  );
  renderIntake();
  const vinInput = await screen.findByLabelText(/^vin$/i);
  await userEvent.type(vinInput, "1M8GDM9AXKP042788");
  await waitFor(() => expect(decodeVin).toHaveBeenCalledWith("1M8GDM9AXKP042788"));
  await userEvent.clear(vinInput);
  await userEvent.type(vinInput, "1M8GDM9AXKP042789");
  await waitFor(() => expect(decodeVin).toHaveBeenCalledWith("1M8GDM9AXKP042789"));

  await act(async () => answerOldVin({ year: 1989, make: "MOTOR COACH INDUSTRIES", model: "102C3" }));
  expect(screen.getByLabelText(/^year/i)).toHaveValue("");
  expect(screen.getByLabelText(/^make/i)).toHaveValue("");
});

test("submits the claim and clears the draft", async () => {
  saveDraft(7, { ...filledDraft(), step: 2 });
  vi.mocked(createClaim).mockResolvedValue({ id: 42 } as Awaited<ReturnType<typeof createClaim>>);
  renderIntake();
  await userEvent.click(await screen.findByRole("button", { name: /submit/i }));
  expect(createClaim).toHaveBeenCalledWith(
    expect.objectContaining({
      vin: "1M8GDM9AXKP042788",
      submission_tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }),
  );
  expect(await screen.findByText("claim page")).toBeInTheDocument();
  expect(loadDraft(7)).toBeNull();
});

test("restores step 2 with photos after a reload", async () => {
  const draft = { ...filledDraft(), step: 2 as const };
  draft.photos.push({
    localId: "z",
    kind: "damage",
    status: "failed",
    needsRepick: true,
    key: null,
    description: "Wheel LF",
    thumbnail: "data:z",
    originalFilename: "z.jpg",
  });
  saveDraft(7, draft);
  renderIntake();
  // By role: Base UI's Combobox also renders a hidden form input holding the same value.
  const descriptions = await screen.findAllByRole("combobox", { name: "Description" });
  expect(descriptions.map((input) => (input as HTMLInputElement).value)).toEqual([
    "Wheel RF",
    "Wheel LF",
  ]);
  expect(screen.getByRole("button", { name: /pick again/i })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /submit/i })).toBeDisabled();
});

// Two submits at once carry the same photo keys, and the second gets a 500 (found in Task 7).
test("Submit can't be tapped again while the claim is sending", async () => {
  saveDraft(7, { ...filledDraft(), step: 2 });
  vi.mocked(createClaim).mockReturnValue(new Promise(() => {})); // the server never answers
  renderIntake();
  const submit = await screen.findByRole("button", { name: /submit/i });
  await userEvent.click(submit);
  expect(submit).toBeDisabled();
  await userEvent.click(submit);
  expect(createClaim).toHaveBeenCalledTimes(1);
});

// The tech must see why, and keep everything they entered so they can try again.
test("a failed submit shows the server's reason and keeps the draft", async () => {
  saveDraft(7, { ...filledDraft(), step: 2 });
  vi.mocked(createClaim).mockRejectedValue(new ApiError(422, "Photo upload not found"));
  renderIntake();
  await userEvent.click(await screen.findByRole("button", { name: /submit/i }));
  expect(await screen.findByText("Photo upload not found")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /submit/i })).toBeEnabled();
  expect(loadDraft(7)).not.toBeNull();
});

// Design §8: a photo the phone can't open shows CANT_OPEN_PHOTO. Picked together with others,
// it mustn't stop them being added.
test("a damage photo that can't be opened shows why, and the others are still added", async () => {
  saveDraft(7, { ...filledDraft(), step: 2 });
  vi.mocked(makeThumbnail).mockImplementation(async (file) => {
    if ((file as File).name === "bad.heic.jpg") throw new Error("can't decode");
    return "data:thumb";
  });
  vi.mocked(uploadPhoto).mockResolvedValue("uploads/7/good.jpg");
  renderIntake();
  await userEvent.upload(await screen.findByLabelText(/damage photos/i), [
    jpeg("bad.heic.jpg"),
    jpeg("good.jpg"),
  ]);
  expect(await screen.findByText(CANT_OPEN_PHOTO)).toBeInTheDocument();
  expect(await screen.findByText("good.jpg")).toBeInTheDocument();
  expect(screen.queryByText("bad.heic.jpg")).toBeNull();
});
