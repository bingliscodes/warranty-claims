import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router";
import {
  ApiError,
  getClaim,
  getOptions,
  listMessages,
  listPhotos,
  markRead,
} from "@/api/client";
import type { ClaimPhoto } from "@/api/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useMe } from "@/session/useMe";
import AddPhotos from "./AddPhotos";
import ChatThread from "./ChatThread";
import ClaimFields from "./ClaimFields";
import PhotoGallery from "./PhotoGallery";
import { permissions } from "./permissions";
import { keepShownUrls } from "./photos";
import { STATUS_LABELS } from "./status";

/** /claims/:id: one claim's fields, photos and chat (design §9). */
export default function ClaimDetailPage() {
  const { id } = useParams();
  const claimId = Number(id);
  const validId = Number.isInteger(claimId) && claimId > 0;
  const { data: me } = useMe();

  const claim = useQuery({
    queryKey: ["claim", claimId],
    queryFn: () => getClaim(claimId),
    enabled: validId,
    // Design §9: the fields aren't re-checked while the page is open, so half-typed edits stay.
    refetchOnWindowFocus: false,
    // A missing claim won't turn up on a retry; a server that didn't answer might.
    retry: (failures, error) =>
      failures < 3 && !(error instanceof ApiError && error.status === 404),
  });
  // The company names for the reviewer's form, and the damage labels for the photos.
  const options = useQuery({
    queryKey: ["options"],
    queryFn: () => getOptions(),
  });
  const photos = useQuery({
    queryKey: ["claim", claimId, "photos"],
    queryFn: () => listPhotos(claimId),
    enabled: validId,
    // Design §9: checked every 10 seconds, so photos a tech adds show up.
    refetchInterval: 10_000,
    // Design §9: every call signs fresh links, so a photo on screen keeps the one it has. This
    // runs on every new answer, including the list a photo change writes back.
    structuralSharing: (shown, fresh) =>
      keepShownUrls(shown as ClaimPhoto[] | undefined, fresh as ClaimPhoto[]),
  });
  // Design §9, §10: the whole thread, checked every 10 seconds.
  const messages = useQuery({
    queryKey: ["claim", claimId, "messages"],
    queryFn: () => listMessages(claimId),
    enabled: validId,
    refetchInterval: 10_000,
  });

  // Once the messages and the photos have loaded,
  // mark the claim read, and again whenever a newer message or photo shows up. After each one,
  // invalidate ["claims"] so the list's unread dots refresh.
  const queryClient = useQueryClient();

  const loaded = messages.data !== undefined && photos.data !== undefined;

  const newestMessageId = messages.data?.at(-1)?.id ?? 0;
  const photoIds = (photos.data ?? []).map((p) => p.id);
  const newestPhotoId = Math.max(0, ...photoIds);

  useEffect(() => {
    if (!loaded) return;
    async function mark() {
      await markRead(claimId);
      queryClient.invalidateQueries({ queryKey: ["claims"] });
    }
    mark();
  }, [claimId, queryClient, loaded, newestMessageId, newestPhotoId]);

  // Another tech's claim is a 404 too (design §5), so it reads the same as a missing one.
  const notFound =
    !validId || (claim.error instanceof ApiError && claim.error.status === 404);
  if (notFound) return <p>Claim not found</p>;
  if (claim.error)
    return (
      <div className="space-y-2">
        <p>Can't reach the server</p>
        <Button onClick={() => claim.refetch()}>Retry</Button>
      </div>
    );
  if (!claim.data || !me) return null;

  const c = claim.data;
  const can = permissions(me, c, photos.data ?? []);

  return (
    <div className="grid gap-6">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">
          {c.customer_first_name} {c.customer_last_name}
        </h1>
        <Badge variant="secondary">{STATUS_LABELS[c.status]}</Badge>
        <span className="text-muted-foreground">
          {c.claim_number ? `Claim ${c.claim_number}` : "No claim number yet"}
        </span>
      </header>

      <ClaimFields
        claim={c}
        editable={can.editClaim}
        companies={options.data?.warranty_companies ?? []}
      />

      {/* Design §9: a failed 10-second check keeps what's on screen, and the next check tries
          again. "Couldn't load" shows only when nothing has loaded yet. */}
      {photos.data ? (
        <PhotoGallery
          claim={c}
          photos={photos.data}
          labels={options.data?.damage_labels ?? []}
          editable={can.editPhotos}
          exportable={can.exportPhotos}
        />
      ) : (
        photos.error && (
          <div className="space-y-2">
            <p>Couldn't load the photos</p>
            <Button onClick={() => photos.refetch()}>Retry</Button>
          </div>
        )
      )}

      {/* Shown once the photos have loaded, so the mileage rule sees the real list. */}
      {photos.data && can.addPhotos && (
        <AddPhotos
          claimId={c.id}
          labels={options.data?.damage_labels ?? []}
          canAddMileage={can.addMileagePhoto}
        />
      )}

      {/* The same for the chat, so a failed check never takes away a half-typed message. */}
      {messages.data ? (
        <ChatThread claimId={c.id} messages={messages.data} />
      ) : (
        messages.error && (
          <div className="space-y-2">
            <p>Couldn't load the messages</p>
            <Button onClick={() => messages.refetch()}>Retry</Button>
          </div>
        )
      )}
    </div>
  );
}
