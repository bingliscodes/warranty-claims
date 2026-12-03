import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { addPhotos } from "@/api/client";
import { DamagePhotoCard } from "@/components/DamagePhotoCard";
import {
  CANT_OPEN_PHOTO,
  PhotoPicker,
  PhotoSlot,
} from "@/components/PhotoSlot";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import type { DraftPhoto } from "@/intake/draft";
import { photoProblems, toPhotoRef } from "@/intake/validate";
import { usePhotoList } from "@/photos/usePhotoList";

/**
 * The owning tech adds photos to a submitted claim (design §9): damage photos with labels, plus a
 * mileage photo while the claim has none. The picked photos live only in memory, so a reload
 * loses the ones not sent yet.
 */
export default function AddPhotos({
  claimId,
  labels,
  canAddMileage,
}: {
  claimId: number;
  labels: string[];
  canAddMileage: boolean;
}) {
  const [photos, setPhotos] = useState<DraftPhoto[]>([]);
  const list = usePhotoList(setPhotos);
  const queryClient = useQueryClient();
  // A picked photo that couldn't be opened (CANT_OPEN_PHOTO), one per picker, until its next pick.
  const [damageError, setDamageError] = useState<string | null>(null);
  const [mileageError, setMileageError] = useState<string | null>(null);

  const send = useMutation({
    mutationFn: () => addPhotos(claimId, photos.map(toPhotoRef)),
    // Design §9: empty the list, and fetch the photos again so the new ones show with the others.
    onSuccess: () => {
      list.clear();
      queryClient.invalidateQueries({ queryKey: ["claim", claimId, "photos"] });
    },
  });

  // Intake's photo rules (design §9). Nothing picked isn't a problem to list: Send just waits.
  const problems = photos.length === 0 ? [] : photoProblems(photos);
  const damagePhotos = photos.filter((p) => p.kind === "damage");
  const mileagePhoto = photos.find((p) => p.kind === "mileage");

  function onDamagePhotos(files: File[]) {
    setDamageError(null);
    for (const file of files) {
      list
        .addPhoto(file, "damage")
        .catch(() => setDamageError(CANT_OPEN_PHOTO));
    }
  }

  function onMileagePhoto(file: File) {
    setMileageError(null);
    list
      .addPhoto(file, "mileage")
      .catch(() => setMileageError(CANT_OPEN_PHOTO));
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Add photos</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        {damagePhotos.map((photo) => (
          <DamagePhotoCard
            key={photo.localId}
            photo={photo}
            labels={labels}
            onDescription={(label) => list.setDescription(photo.localId, label)}
            onRetry={() => list.retryPhoto(photo.localId)}
            onRepick={(file) =>
              list
                .repickPhoto(photo.localId, file)
                .catch(() => setDamageError(CANT_OPEN_PHOTO))
            }
            onRemove={() => list.removePhoto(photo.localId)}
          />
        ))}
        <Label htmlFor="add_damage_photos" className="sr-only">
          Add damage photos
        </Label>
        <PhotoPicker
          id="add_damage_photos"
          buttonText="Add damage photos"
          multiple
          onPick={onDamagePhotos}
          error={damageError ?? undefined}
        />
        {damageError && (
          <p id="add_damage_photos-error" className="text-sm text-destructive">
            {damageError}
          </p>
        )}

        {canAddMileage && (
          <PhotoSlot
            id="add_mileage_photo"
            label="Add mileage photo"
            photo={mileagePhoto}
            error={mileageError ?? undefined}
            onPick={onMileagePhoto}
            onRetry={() =>
              mileagePhoto && list.retryPhoto(mileagePhoto.localId)
            }
            onRepick={(file) =>
              mileagePhoto &&
              list
                .repickPhoto(mileagePhoto.localId, file)
                .catch(() => setMileageError(CANT_OPEN_PHOTO))
            }
            onRemove={() =>
              mileagePhoto && list.removePhoto(mileagePhoto.localId)
            }
          />
        )}

        {problems.length > 0 && (
          <ul
            id="send-missing"
            className="list-disc pl-5 text-sm text-muted-foreground"
          >
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        )}
        {send.error && (
          <Alert variant="destructive">
            <AlertDescription>{send.error.message}</AlertDescription>
          </Alert>
        )}
        <div className="flex items-center justify-end gap-3">
          {send.isSuccess && photos.length === 0 && (
            <p role="status" className="text-sm text-muted-foreground">
              Photos added
            </p>
          )}
          <Button
            onClick={() => send.mutate()}
            // Disabled while sending too, so a double tap can't send the photos twice (plan Task 16).
            disabled={
              photos.length === 0 || problems.length > 0 || send.isPending
            }
            aria-describedby={problems.length > 0 ? "send-missing" : undefined}
          >
            Send photos
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
