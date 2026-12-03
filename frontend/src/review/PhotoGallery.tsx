import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { exportPhotosUrl, updatePhoto } from "@/api/client";
import type { ClaimDetail, ClaimPhoto } from "@/api/types";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type PhotoChange = { description?: string; excluded?: boolean };

/**
 * The claim's photos (design §9): "Info photos" (VIN, mileage) and "Damage photos".
 * - editable: each damage photo gets a label dropdown that saves on pick, and each photo an
 *   exclude/include toggle.
 * - exportable: the "Download all photos" link, hidden when every photo is excluded (§12).
 */
export default function PhotoGallery({
  claim,
  photos,
  labels,
  editable,
  exportable,
}: {
  claim: ClaimDetail;
  photos: ClaimPhoto[];
  labels: string[];
  editable: boolean;
  exportable: boolean;
}) {
  const info = photos.filter((p) => p.kind !== "damage");
  const damage = photos.filter((p) => p.kind === "damage");
  const allExcluded = photos.every((p) => p.excluded);
  const mileage = claim.form_data.mileage;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Photos</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <h3 className="font-medium">Info photos</h3>
        {info.map((photo) => (
          <PhotoItem
            key={photo.id}
            claimId={claim.id}
            photo={photo}
            editable={editable}
          >
            <p className="text-sm">
              {photo.kind === "vin"
                ? `VIN ${claim.vin}`
                : `Mileage ${mileage === null ? "not entered" : mileage.toLocaleString("en-US")}`}
            </p>
          </PhotoItem>
        ))}

        <h3 className="font-medium">Damage photos</h3>
        {damage.length === 0 && (
          <p className="text-sm text-muted-foreground">No damage photos</p>
        )}
        {damage.map((photo) => (
          <PhotoItem
            key={photo.id}
            claimId={claim.id}
            photo={photo}
            editable={editable}
            labels={labels}
          />
        ))}

        {exportable &&
          (allExcluded ? (
            <p className="text-sm text-muted-foreground">
              Every photo is excluded, so there's nothing to download.
            </p>
          ) : (
            // A plain link, not a fetch: the browser downloads the zip itself.
            <a
              href={exportPhotosUrl(claim.id)}
              className={cn(
                buttonVariants({ variant: "outline" }),
                "justify-self-start",
              )}
            >
              Download all photos
            </a>
          ))}
      </CardContent>
    </Card>
  );
}

const ALT = {
  vin: "VIN photo",
  mileage: "Mileage photo",
  damage: "Damage photo",
};

/**
 * One photo: a thumbnail that opens the full photo in a new tab, then what the user can do.
 * Each photo saves its own changes, so one photo's failure shows next to that photo.
 */
function PhotoItem({
  claimId,
  photo,
  editable,
  labels,
  children,
}: {
  claimId: number;
  photo: ClaimPhoto;
  editable: boolean;
  /** Given for damage photos: the label dropdown's choices. */
  labels?: string[];
  children?: ReactNode;
}) {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (change: PhotoChange) => updatePhoto(claimId, photo.id, change),
    // The photos query keeps the link already shown (keepShownUrls), so this doesn't reload it.
    onSuccess: (updated) =>
      queryClient.setQueryData<ClaimPhoto[]>(
        ["claim", claimId, "photos"],
        (list) => list?.map((p) => (p.id === updated.id ? updated : p)),
      ),
  });
  // While a pick is saving, show the picked label rather than the old one.
  const description =
    (save.isPending && save.variables.description) || photo.description;
  // What's typed in the label box, to search the labels; null when the list is closed.
  const [typed, setTyped] = useState<string | null>(null);
  const inputId = `description-${photo.id}`;

  return (
    <div className="flex gap-3 rounded-md border p-2">
      <a href={photo.url} target="_blank" rel="noreferrer" className="shrink-0">
        <img
          src={photo.url}
          alt={photo.description ?? ALT[photo.kind]}
          className={cn(
            "size-24 rounded-sm object-cover",
            photo.excluded && "opacity-40",
          )}
        />
      </a>
      <div className="grid min-w-0 flex-1 content-start gap-2">
        {children}
        {photo.excluded && (
          <Badge variant="outline" className="justify-self-start">
            Excluded
          </Badge>
        )}

        {labels && !editable && (
          <p className="text-sm">{photo.description ?? "—"}</p>
        )}
        {labels && editable && (
          <div className="grid gap-1.5">
            <Label htmlFor={inputId}>Description</Label>
            <Combobox
              items={labels}
              value={description}
              // The box shows the saved label: typed text lasts only while the list is open, so
              // leaving the box without a pick puts the label back (design §9).
              inputValue={typed ?? description ?? ""}
              onInputValueChange={(text: string) => setTyped(text)}
              onOpenChange={(open: boolean) => {
                if (!open) setTyped(null);
              }}
              onValueChange={(label: string | null) => {
                // Clearing the box isn't a change: a damage photo always keeps a label.
                if (label && label !== photo.description)
                  save.mutate({ description: label });
              }}
              autoHighlight
            >
              <ComboboxInput
                id={inputId}
                className="w-full"
                disabled={save.isPending}
                // Clearing the box doesn't open the list, so leaving it must reset it too.
                onBlur={() => setTyped(null)}
              />
              <ComboboxContent>
                <ComboboxEmpty>No description matches</ComboboxEmpty>
                <ComboboxList>
                  {(label: string) => (
                    <ComboboxItem key={label} value={label}>
                      {label}
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          </div>
        )}

        {editable && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="justify-self-start"
            disabled={save.isPending}
            onClick={() => save.mutate({ excluded: !photo.excluded })}
          >
            {photo.excluded ? "Include in export" : "Exclude from export"}
          </Button>
        )}
        {save.error && (
          // No Retry button: picking again, or clicking the toggle again, is the retry (design §9).
          <p className="text-sm text-destructive">
            Couldn't save: {save.error.message}
          </p>
        )}
      </div>
    </div>
  );
}
