import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ClaimSummary } from "../api/types";
import { renderWithProviders } from "../test/render";
import ClaimsListPage from "./ClaimsListPage";

vi.mock("../api/client", async (orig) => ({ ...(await orig<typeof import("../api/client")>()), getMe: vi.fn(), listClaims: vi.fn() }));
import { getMe, listClaims } from "../api/client";

const row = (id: number, over: Partial<ClaimSummary> = {}): ClaimSummary => ({
  id, status: "submitted", created_at: "2026-11-13T15:00:00Z", warranty_company: "Assurant",
  customer_first_name: "Jane", customer_last_name: "Smith", vin: "1M8GDM9AXKP042788", claim_number: null,
  owner: { id: 7, name: "Tess", role: "tech" }, unread: false, ...over,
});
const asRole = (role: "tech" | "reviewer") => vi.mocked(getMe).mockResolvedValue({ id: 1, name: "X", role, email: null });
const noClaims = () => vi.mocked(listClaims).mockResolvedValue({ items: [], total: 0, page: 1, limit: 25 });

test("lists claims with unread markers", async () => {
  asRole("reviewer");
  vi.mocked(listClaims).mockResolvedValue({ items: [row(1, { unread: true }), row(2, { customer_last_name: "Patel" })], total: 2, page: 1, limit: 25 });
  renderWithProviders(<ClaimsListPage />);
  expect(await screen.findAllByText("KP042788")).toHaveLength(2);
  expect(screen.getAllByLabelText("Unread")).toHaveLength(1);
  expect(screen.getByRole("link", { name: /jane smith/i })).toHaveAttribute("href", "/claims/1");
});

// Design §9: the filters live in the URL, so Back from a claim lands on the same page.
test("opens with the filters in the URL", async () => {
  asRole("reviewer");
  noClaims();
  renderWithProviders(<ClaimsListPage />, { route: "/?q=smith&status=closed&page=3" });
  await waitFor(() => expect(listClaims).toHaveBeenLastCalledWith(expect.objectContaining({ q: "smith", status: "closed", page: 3 })));
  expect(screen.getByLabelText("Search")).toHaveValue("smith");
});

test("a search queries the API from page 1", async () => {
  asRole("reviewer");
  noClaims();
  renderWithProviders(<ClaimsListPage />, { route: "/?page=2" });
  await userEvent.type(await screen.findByLabelText("Search"), "smith");
  await waitFor(() => expect(listClaims).toHaveBeenLastCalledWith(expect.objectContaining({ q: "smith", page: 1 })));
});

test("a status filter queries the API from page 1", async () => {
  asRole("reviewer");
  noClaims();
  renderWithProviders(<ClaimsListPage />, { route: "/?page=2" });
  await userEvent.click(await screen.findByRole("combobox", { name: /status/i }));
  await userEvent.click(await screen.findByRole("option", { name: /approved/i }));
  await waitFor(() => expect(listClaims).toHaveBeenLastCalledWith(expect.objectContaining({ status: "approved", page: 1 })));
});

test("pagination", async () => {
  asRole("reviewer");
  vi.mocked(listClaims).mockResolvedValue({ items: [row(1)], total: 30, page: 1, limit: 25 });
  renderWithProviders(<ClaimsListPage />);
  expect(await screen.findByText("Page 1 of 2")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: /next/i }));
  await waitFor(() => expect(listClaims).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 })));
});

test("only techs see New claim", async () => {
  asRole("tech");
  noClaims();
  renderWithProviders(<ClaimsListPage />);
  expect(await screen.findByRole("link", { name: /new claim/i })).toHaveAttribute("href", "/intake");
});

// Design §9: a failed load says so; the filters live in the URL, so Retry asks for the same page.
test("a failed load offers Retry, which asks again with the same filters", async () => {
  asRole("reviewer");
  vi.mocked(listClaims).mockRejectedValueOnce(new Error("Network down")).mockResolvedValue({ items: [row(1)], total: 30, page: 2, limit: 25 });
  renderWithProviders(<ClaimsListPage />, { route: "/?q=smith&status=closed&page=2" });
  expect(await screen.findByText("Can't reach the server")).toBeInTheDocument();
  expect(screen.getByLabelText("Search")).toHaveValue("smith");
  await userEvent.click(screen.getByRole("button", { name: /retry/i }));
  expect(await screen.findByText("KP042788")).toBeInTheDocument();
  expect(listClaims).toHaveBeenCalledTimes(2);
  expect(listClaims).toHaveBeenLastCalledWith(expect.objectContaining({ q: "smith", status: "closed", page: 2 }));
});

// The page comes from the URL, which can be typed or bookmarked.
test.each(["abc", "0", "-2", "1.5"])("a page of %j in the URL asks for page 1", async (bad) => {
  asRole("reviewer");
  noClaims();
  renderWithProviders(<ClaimsListPage />, { route: `/?page=${bad}` });
  await waitFor(() => expect(listClaims).toHaveBeenCalled());
  expect(listClaims).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }));
});

// A bookmarked page that no longer exists, because fewer claims match now.
test("a page past the end can go back but not forward", async () => {
  asRole("reviewer");
  vi.mocked(listClaims).mockResolvedValue({ items: [], total: 30, page: 3, limit: 25 });
  renderWithProviders(<ClaimsListPage />, { route: "/?status=submitted&page=3" });
  expect(await screen.findByText("Page 3 of 2")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /next/i })).toBeDisabled();
  expect(screen.getByRole("button", { name: /previous/i })).toBeEnabled();
});
