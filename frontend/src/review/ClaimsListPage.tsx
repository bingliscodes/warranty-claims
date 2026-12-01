import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { listClaims } from "@/api/client";
import type { ClaimStatus } from "@/api/types";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useDebounced } from "@/lib/useDebounced";
import { useMe } from "@/session/useMe";

const STATUS_LABELS: Record<ClaimStatus, string> = {
  submitted: "Submitted",
  approved: "Approved",
  closed: "Closed",
};
const STATUSES = Object.keys(STATUS_LABELS) as ClaimStatus[];
// The status filter's choices. "all" stands for no status in the URL, so the API gets none.
const STATUS_FILTER = { all: "All", ...STATUS_LABELS };

// Design §9: a phone shows only the dot, customer, VIN and status; these columns need a wider screen.
const WIDE_ONLY = "hidden sm:table-cell";

/** The home page: the claims this user can see (design §9). Search, status and page live in the URL. */
export default function ClaimsListPage() {
  const { data: me } = useMe();
  const isTech = me?.role === "tech";
  const [searchParams, setSearchParams] = useSearchParams();

  const q = searchParams.get("q") ?? "";
  const debouncedQ = useDebounced(q, 300);
  const status = STATUSES.find((s) => s === searchParams.get("status"));
  const pageInUrl = Number(searchParams.get("page") ?? "1");
  const page = Number.isInteger(pageInUrl) && pageInUrl >= 1 ? pageInUrl : 1;

  function setFilter(name: "q" | "status", value: string) {
    const next = new URLSearchParams(searchParams);

    if (!value) next.delete(name);
    else next.set(name, value);

    next.delete("page");
    setSearchParams(next, { replace: name === "q" });
  }

  const claims = useQuery({
    queryKey: [
      "claims",
      {
        q: debouncedQ,
        status,
        page,
      },
    ],
    queryFn: () =>
      listClaims({
        q: debouncedQ,
        status,
        page,
      }),
    placeholderData: keepPreviousData, // keeps the old rows on screen while next page loads
  });

  const total = claims.data?.total ?? 0;
  const limit = claims.data?.limit ?? 25;
  const pages = Math.max(Math.ceil(total / limit), 1);

  function goToPage(page: number) {
    const next = new URLSearchParams(searchParams);
    next.set("page", String(page));
    setSearchParams(next);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <h1 className="mr-auto text-2xl font-semibold">Claims</h1>
        {/* Design §8: techs start a claim here too, beside the nav bar's link. */}
        {isTech && (
          <Link to="/intake" className={buttonVariants()}>
            New claim
          </Link>
        )}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="search">Search</Label>
          <Input
            id="search"
            type="search"
            placeholder="Name, VIN or claim number"
            className="w-64"
            value={q}
            onChange={(e) => setFilter("q", e.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label id="status-label">Status</Label>
          <Select
            items={STATUS_FILTER}
            value={status ?? "all"}
            onValueChange={(value) =>
              setFilter("status", !value || value === "all" ? "" : value)
            }
          >
            <SelectTrigger aria-labelledby="status-label" className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(STATUS_FILTER).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {claims.isPending ? null : claims.error ? (
        <div className="space-y-2">
          <p>Can't reach the server</p>
          <Button onClick={() => claims.refetch()}>Retry</Button>
        </div>
      ) : claims.data.items.length === 0 ? (
        <p className="text-muted-foreground">
          {q || status ? "No claims match" : "No claims yet"}
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-6">
                <span className="sr-only">Unread</span>
              </TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>VIN</TableHead>
              <TableHead className={WIDE_ONLY}>Company</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className={WIDE_ONLY}>Claim no.</TableHead>
              <TableHead className={WIDE_ONLY}>Submitted</TableHead>

              {!isTech && <TableHead className={WIDE_ONLY}>Tech</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {claims.data.items.map((claim) => (
              <TableRow key={claim.id}>
                <TableCell>
                  {claim.unread && (
                    <span
                      role="img"
                      aria-label="Unread"
                      className="block size-2 rounded-full bg-primary"
                    />
                  )}
                </TableCell>
                <TableCell>
                  <Link
                    to={`/claims/${claim.id}`}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {claim.customer_first_name} {claim.customer_last_name}
                  </Link>
                </TableCell>
                <TableCell className="font-mono">
                  {claim.vin.slice(-8)}
                </TableCell>
                <TableCell className={WIDE_ONLY}>
                  {claim.warranty_company}
                </TableCell>
                <TableCell>
                  <Badge variant="secondary">
                    {STATUS_LABELS[claim.status]}
                  </Badge>
                </TableCell>
                <TableCell className={WIDE_ONLY}>
                  {claim.claim_number ?? "—"}
                </TableCell>
                <TableCell className={WIDE_ONLY}>
                  {new Date(claim.created_at).toLocaleDateString(undefined, {
                    dateStyle: "medium",
                  })}
                </TableCell>
                {!isTech && (
                  <TableCell className={WIDE_ONLY}>
                    {claim.owner.name}
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {claims.data && (
        <div className="flex items-center justify-end gap-3">
          <Button
            variant="outline"
            disabled={page <= 1}
            onClick={() => goToPage(page - 1)}
          >
            Previous
          </Button>
          <span className="text-sm text-muted-foreground">
            Page {page} of {pages}
          </span>
          <Button
            variant="outline"
            disabled={page >= pages}
            onClick={() => goToPage(page + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
