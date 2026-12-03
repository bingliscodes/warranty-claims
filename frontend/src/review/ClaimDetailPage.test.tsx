import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../test/render";
import ClaimDetailPage from "./ClaimDetailPage";

vi.mock("../api/client", async (orig) => ({ ...(await orig<typeof import("../api/client")>()),
  getMe: vi.fn(), getClaim: vi.fn(), updateClaim: vi.fn(), getOptions: vi.fn(), listPhotos: vi.fn(), updatePhoto: vi.fn(),
  addPhotos: vi.fn(), listMessages: vi.fn(), postMessage: vi.fn(), markRead: vi.fn() }));
vi.mock("../photos/image", () => ({ makeThumbnail: vi.fn(async () => "data:thumb") }));
vi.mock("../photos/upload", async (orig) => ({ ...(await orig<typeof import("../photos/upload")>()), uploadPhoto: vi.fn() }));
import * as api from "../api/client";
import { uploadPhoto } from "../photos/upload";

const jpeg = (name: string) => new File(["x"], name, { type: "image/jpeg" });

const claim = { id: 7, status: "submitted", created_at: "2026-11-13T15:00:00Z", updated_at: "2026-11-13T15:00:00Z",
  warranty_company: "Assurant", customer_first_name: "Jane", customer_last_name: "Smith", vin: "1M8GDM9AXKP042788",
  claim_number: null, submission_tz: "America/New_York", unread: false, owner: { id: 3, name: "Tess", role: "tech" },
  form_data: { customer_phone: "6085550134", customer_address: "100 Main St", customer_city: "Cary", customer_state: "NC",
    customer_zip: "27519", vehicle_year: 2024, vehicle_make: "Honda", vehicle_model: "Civic", mileage: null, contract_number: null } };
const photo = (id: number, over = {}) => ({ id, kind: "damage", description: "Roof Rails", excluded: false, original_filename: "a.jpg",
  added_by: { id: 3, name: "Tess", role: "tech" }, created_at: "2026-11-13T15:00:00Z", url: `http://s3/p${id}.jpg`,
  export_filename: "ASSURANT.KP042788.SMITH.Roof.Rails.11.26.jpg", ...over });

const message = (id: number, contents: string) => ({ id, contents, created_at: "2026-11-13T15:00:00Z",
  sender: { id: 1, name: "Kim", role: "reviewer" as const } });

// The read-state tests run the 10-second checks on fake timers.
afterEach(() => vi.useRealTimers());

function renderDetail(me: { id: number; role: "tech" | "reviewer" }, over = {},
                      photos = [photo(10, { kind: "vin", description: null }), photo(11)]) {
  vi.mocked(api.getMe).mockResolvedValue({ ...me, name: "X", email: null });
  vi.mocked(api.getClaim).mockResolvedValue({ ...claim, ...over } as never);
  vi.mocked(api.getOptions).mockResolvedValue({ damage_labels: ["Roof Rails", "Door Edges"], warranty_companies: ["Assurant"] });
  vi.mocked(api.listPhotos).mockResolvedValue(photos as never);
  vi.mocked(api.listMessages).mockResolvedValue([]);
  vi.mocked(api.markRead).mockResolvedValue(undefined);
  return renderWithProviders(<ClaimDetailPage />, { route: "/claims/7", path: "/claims/:id" });
}

// --- Fields ------------------------------------------------------------------------

test("reviewer updates status and claim number", async () => {
  vi.mocked(api.updateClaim).mockResolvedValue(claim as never);
  renderDetail({ id: 1, role: "reviewer" });
  await userEvent.click(await screen.findByRole("combobox", { name: /status/i }));
  await userEvent.click(await screen.findByRole("option", { name: /approved/i }));
  await userEvent.type(screen.getByLabelText(/claim number/i), "AUTH-51");
  await userEvent.click(screen.getByRole("button", { name: /^save$/i }));
  expect(api.updateClaim).toHaveBeenCalledWith(7, { status: "approved", claim_number: "AUTH-51" });
});

test("tech sees the claim read-only", async () => {
  renderDetail({ id: 3, role: "tech" });
  expect(await screen.findByRole("heading", { name: "Jane Smith" })).toBeInTheDocument();
  expect(await screen.findByText("Cary")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^save$/i })).toBeNull();
  expect(await screen.findByText("Roof Rails")).toBeInTheDocument(); // the damage label, as text
  expect(screen.queryByLabelText("Description")).toBeNull();
  expect(screen.queryByRole("button", { name: /exclude from export/i })).toBeNull();
  expect(screen.queryByRole("link", { name: /download all photos/i })).toBeNull();
});

// Design §9: the reviewer's form reuses the intake rules, shown after the first Save.
test("a field with a problem shows its message and nothing is sent", async () => {
  renderDetail({ id: 1, role: "reviewer" });
  await userEvent.clear(await screen.findByLabelText("ZIP"));
  await userEvent.click(screen.getByRole("button", { name: /^save$/i }));
  expect(screen.getByText("Required")).toBeInTheDocument();
  expect(screen.getByLabelText("ZIP")).toHaveFocus();
  expect(api.updateClaim).not.toHaveBeenCalled();
});

// A typed mileage that isn't a number would otherwise be sent as null and clear the mileage.
test("a mileage that isn't a whole number is refused before sending", async () => {
  renderDetail({ id: 1, role: "reviewer" });
  await userEvent.type(await screen.findByLabelText("Mileage"), "12k");
  await userEvent.click(screen.getByRole("button", { name: /^save$/i }));
  expect(screen.getByText("Mileage must be a whole number up to 2,000,000")).toBeInTheDocument();
  expect(api.updateClaim).not.toHaveBeenCalled();
});

test("a rejected save shows the server's message", async () => {
  vi.mocked(api.updateClaim).mockRejectedValue(new api.ApiError(422, "Year must be between 1900 and 2028"));
  renderDetail({ id: 1, role: "reviewer" });
  await userEvent.type(await screen.findByLabelText(/claim number/i), "AUTH-51");
  await userEvent.click(screen.getByRole("button", { name: /^save$/i }));
  expect(await screen.findByText("Year must be between 1900 and 2028")).toBeInTheDocument();
});

test("Save is disabled until something changes", async () => {
  renderDetail({ id: 1, role: "reviewer" });
  expect(await screen.findByRole("button", { name: /^save$/i })).toBeDisabled();
});

// --- Photos ------------------------------------------------------------------------

test("reviewer excludes a photo", async () => {
  vi.mocked(api.updatePhoto).mockResolvedValue(photo(11, { excluded: true }) as never);
  renderDetail({ id: 1, role: "reviewer" });
  await userEvent.click((await screen.findAllByRole("button", { name: /exclude from export/i }))[1]);
  expect(api.updatePhoto).toHaveBeenCalledWith(7, 11, { excluded: true });
  expect(await screen.findByText("Excluded")).toBeInTheDocument();
});

// Design §9: every photo-list call signs a fresh link, so the page keeps the one it shows.
test("a saved photo change keeps the link already shown", async () => {
  vi.mocked(api.updatePhoto).mockResolvedValue(photo(11, { excluded: true, url: "http://s3/p11-fresh.jpg" }) as never);
  renderDetail({ id: 1, role: "reviewer" });
  await userEvent.click((await screen.findAllByRole("button", { name: /exclude from export/i }))[1]);
  expect(await screen.findByText("Excluded")).toBeInTheDocument();
  expect(screen.getByRole("img", { name: "Roof Rails" })).toHaveAttribute("src", "http://s3/p11.jpg");
});

test("picking a damage label saves it", async () => {
  vi.mocked(api.updatePhoto).mockResolvedValue(photo(11, { description: "Door Edges" }) as never);
  renderDetail({ id: 1, role: "reviewer" });
  await userEvent.click(await screen.findByLabelText("Description"));
  await userEvent.click(await screen.findByRole("option", { name: "Door Edges" }));
  expect(api.updatePhoto).toHaveBeenCalledWith(7, 11, { description: "Door Edges" });
});

test("a photo change the server refuses shows its message", async () => {
  vi.mocked(api.updatePhoto).mockRejectedValue(new api.ApiError(404, "Photo not found"));
  renderDetail({ id: 1, role: "reviewer" });
  await userEvent.click((await screen.findAllByRole("button", { name: /exclude from export/i }))[1]);
  expect(await screen.findByText("Couldn't save: Photo not found")).toBeInTheDocument();
});

// The box shows the saved label, so a failed pick goes back: the export uses what's saved.
test("a label that fails to save goes back to the saved one", async () => {
  vi.mocked(api.updatePhoto).mockRejectedValue(new api.ApiError(404, "Photo not found"));
  renderDetail({ id: 1, role: "reviewer" });
  await userEvent.click(await screen.findByLabelText("Description"));
  await userEvent.click(await screen.findByRole("option", { name: "Door Edges" }));
  expect(await screen.findByText("Couldn't save: Photo not found")).toBeInTheDocument();
  expect(screen.getByLabelText("Description")).toHaveValue("Roof Rails");
});

// Design §9: the box shows the saved label, so leaving it without a pick puts that label back.
test.each(["", "door"])("leaving the label box with %j typed puts the saved label back", async (typed) => {
  renderDetail({ id: 1, role: "reviewer" });
  const box = await screen.findByLabelText("Description");
  await userEvent.clear(box);
  if (typed) await userEvent.type(box, typed);
  await userEvent.click(document.body); // click away
  expect(box).toHaveValue("Roof Rails");
  expect(api.updatePhoto).not.toHaveBeenCalled();
});

test("download link points at the export", async () => {
  renderDetail({ id: 1, role: "reviewer" });
  expect(await screen.findByRole("link", { name: /download all photos/i })).toHaveAttribute("href", "/api/claims/7/photos/export");
});

// Design §9, §12: the export would refuse, so the link is hidden and a line says why.
test("no download link when every photo is excluded", async () => {
  renderDetail({ id: 1, role: "reviewer" }, {}, [photo(10, { kind: "vin", description: null, excluded: true }),
    photo(11, { excluded: true })]);
  expect(await screen.findByText(/every photo is excluded/i)).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: /download all photos/i })).toBeNull();
});

// --- Add photos --------------------------------------------------------------------

test("owner can add photos to an open claim, including a missing mileage photo", async () => {
  renderDetail({ id: 3, role: "tech" });
  expect(await screen.findByRole("heading", { name: /add photos/i })).toBeInTheDocument();
  expect(screen.getByLabelText(/add mileage photo/i)).toBeInTheDocument();
});

test("no adding photos once the claim is closed", async () => {
  renderDetail({ id: 3, role: "tech" }, { status: "closed" });
  expect(await screen.findByText("Cary")).toBeInTheDocument();
  expect(await screen.findByText("Roof Rails")).toBeInTheDocument(); // the photos have loaded
  expect(screen.queryByRole("heading", { name: /add photos/i })).toBeNull();
});

test("no mileage option when the claim already has a mileage photo", async () => {
  renderDetail({ id: 3, role: "tech" }, {}, [photo(10, { kind: "vin", description: null }), photo(12, { kind: "mileage", description: null })]);
  expect(await screen.findByRole("heading", { name: /add photos/i })).toBeInTheDocument();
  expect(screen.queryByLabelText(/add mileage photo/i)).toBeNull();
});

// Design §9: Send follows intake's photo rules, listed while it's disabled.
test("Send waits for a picked photo to have a label", async () => {
  vi.mocked(uploadPhoto).mockResolvedValue("uploads/3/a.jpg");
  renderDetail({ id: 3, role: "tech" });
  const send = await screen.findByRole("button", { name: /^send photos$/i });
  expect(send).toBeDisabled(); // nothing picked yet
  await userEvent.upload(screen.getByLabelText(/add damage photos/i), jpeg("a.jpg"));
  expect(await screen.findByText("Pick a description for every damage photo")).toBeInTheDocument();
  expect(send).toBeDisabled();
});

// Design §9: after a send, the list empties and the new photos show with the others.
test("sends the picked photos, then shows them with the others", async () => {
  vi.mocked(uploadPhoto).mockResolvedValue("uploads/3/a.jpg");
  vi.mocked(api.addPhotos).mockResolvedValue([photo(13, { description: "Door Edges" })] as never);
  renderDetail({ id: 3, role: "tech" });
  await userEvent.upload(await screen.findByLabelText(/add damage photos/i), jpeg("a.jpg"));
  await userEvent.click(await screen.findByLabelText("Description"));
  await userEvent.click(await screen.findByRole("option", { name: "Door Edges" }));
  vi.mocked(api.listPhotos).mockResolvedValue([photo(10, { kind: "vin", description: null }), photo(11),
    photo(13, { description: "Door Edges" })] as never);
  await userEvent.click(screen.getByRole("button", { name: /^send photos$/i }));

  expect(api.addPhotos).toHaveBeenCalledWith(7, [{ key: "uploads/3/a.jpg", kind: "damage", description: "Door Edges",
    original_filename: "a.jpg" }]);
  expect(await screen.findByText("Photos added")).toBeInTheDocument();
  expect(await screen.findByText("Door Edges")).toBeInTheDocument(); // in the gallery, as text
  expect(screen.queryByLabelText("Description")).toBeNull(); // the list is empty
});

// A failed send keeps the picked photos, so the tech can send them again.
test("a send the server refuses shows its message and keeps the photos", async () => {
  vi.mocked(uploadPhoto).mockResolvedValue("uploads/3/a.jpg");
  vi.mocked(api.addPhotos).mockRejectedValue(new api.ApiError(409, "Claim is closed"));
  renderDetail({ id: 3, role: "tech" });
  await userEvent.upload(await screen.findByLabelText(/add mileage photo/i), jpeg("m.jpg"));
  await waitFor(() => expect(screen.getByRole("button", { name: /^send photos$/i })).toBeEnabled());
  await userEvent.click(screen.getByRole("button", { name: /^send photos$/i }));
  expect(await screen.findByText("Claim is closed")).toBeInTheDocument();
  expect(screen.getByText("m.jpg")).toBeInTheDocument();
});

// --- Chat and read state ------------------------------------------------------------

test("sending a message clears the box and shows it in the thread", async () => {
  vi.mocked(api.postMessage).mockResolvedValue(message(6, "On it") as never);
  renderDetail({ id: 3, role: "tech" });
  const send = await screen.findByRole("button", { name: /^send$/i });
  expect(send).toBeDisabled(); // a blank box
  await userEvent.type(screen.getByLabelText("Message"), "On it");
  vi.mocked(api.listMessages).mockResolvedValue([message(6, "On it")]);
  await userEvent.click(send);
  expect(api.postMessage).toHaveBeenCalledWith(7, "On it");
  await waitFor(() => expect(screen.getByLabelText("Message")).toHaveValue(""));
  expect(await screen.findByText("On it")).toBeInTheDocument();
});

// Design §9: a failed send keeps what was typed.
test("a message the server refuses keeps the text and shows why", async () => {
  vi.mocked(api.postMessage).mockRejectedValue(new api.ApiError(422, "Message is too long"));
  renderDetail({ id: 3, role: "tech" });
  await userEvent.type(await screen.findByLabelText("Message"), "On it");
  await userEvent.click(screen.getByRole("button", { name: /^send$/i }));
  expect(await screen.findByText("Message is too long")).toBeInTheDocument();
  expect(screen.getByLabelText("Message")).toHaveValue("On it");
});

// Design §10: read on open, then again only when a check finds something new, not on every check.
test("marks read on open, and again only when a check finds a new message", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  renderDetail({ id: 1, role: "reviewer" });
  await waitFor(() => expect(api.markRead).toHaveBeenCalledTimes(1));
  await act(() => vi.advanceTimersByTimeAsync(10_000)); // a check that finds nothing new
  expect(api.markRead).toHaveBeenCalledTimes(1);

  vi.mocked(api.listMessages).mockResolvedValue([message(5, "Need a closer shot")]);
  await act(() => vi.advanceTimersByTimeAsync(10_000));
  expect(await screen.findByText("Need a closer shot")).toBeInTheDocument();
  await waitFor(() => expect(api.markRead).toHaveBeenCalledTimes(2));
});

test("a check that finds a new photo marks read again", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  renderDetail({ id: 1, role: "reviewer" });
  await waitFor(() => expect(api.markRead).toHaveBeenCalledTimes(1));
  vi.mocked(api.listPhotos).mockResolvedValue([photo(10, { kind: "vin", description: null }), photo(11),
    photo(12, { description: "Hood" })] as never);
  await act(() => vi.advanceTimersByTimeAsync(10_000));
  expect(await screen.findByRole("img", { name: "Hood" })).toBeInTheDocument();
  await waitFor(() => expect(api.markRead).toHaveBeenCalledTimes(2));
});

// Design §9: a failed check keeps what's on screen, typing included; the next check brings in
// what's new.
test("a failed check keeps the thread and the half-typed message", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  renderDetail({ id: 1, role: "reviewer" });
  await userEvent.type(await screen.findByLabelText("Message"), "Half a thought");
  vi.mocked(api.listMessages).mockRejectedValue(new api.ApiError(503, "Service unavailable"));
  await act(() => vi.advanceTimersByTimeAsync(10_000)); // the Wi-Fi drops: this check fails
  expect(api.listMessages).toHaveBeenCalledTimes(2);
  expect(screen.getByLabelText("Message")).toHaveValue("Half a thought");

  vi.mocked(api.listMessages).mockResolvedValue([message(5, "Need a closer shot")]);
  await act(() => vi.advanceTimersByTimeAsync(10_000)); // it's back: the next check works
  expect(await screen.findByText("Need a closer shot")).toBeInTheDocument();
  expect(screen.getByLabelText("Message")).toHaveValue("Half a thought");
});

// Another tech's claim is a 404 from the API (design §5).
test("a claim the user can't see says so", async () => {
  vi.mocked(api.getMe).mockResolvedValue({ id: 3, role: "tech", name: "X", email: null });
  vi.mocked(api.getClaim).mockRejectedValue(new api.ApiError(404, "Not found"));
  renderWithProviders(<ClaimDetailPage />, { route: "/claims/7", path: "/claims/:id" });
  expect(await screen.findByText("Claim not found")).toBeInTheDocument();
});
