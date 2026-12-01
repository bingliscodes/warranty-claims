import {
  useMutation,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useNavigate } from "react-router";
import { createClaim } from "@/api/client";
import type { FormOptions } from "@/api/types";
import {
  CANT_OPEN_PHOTO,
  PhotoCard,
  PhotoPicker,
  PhotoReadHint,
  PhotoSlot,
  type PhotoRead,
} from "@/components/PhotoSlot";
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { extractMileage } from "@/ocr/extract";
import { recognizeText } from "@/ocr/tesseract";
import { downscaleForOcr } from "@/photos/image";
import type { Intake } from "./IntakePage";
import { toClaimCreate, validateStep2 } from "./validate";
import { clearDraft } from "./draft";

/** Step 2: damage photos with their labels, the optional mileage photo, then Submit (design §8). */
export default function PhotosStep({
  intake,
  options,
  userId,
}: {
  intake: Intake;
  options: UseQueryResult<FormOptions>;
  userId: number;
}) {
  const {
    draft,
    addPhoto,
    retryPhoto,
    repickPhoto,
    removePhoto,
    setDescription,
  } = intake;
  // A picked photo that couldn't be opened (CANT_OPEN_PHOTO), one per picker, until its next pick.
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [damageError, setDamageError] = useState<string | null>(null);
  const [mileageError, setMileageError] = useState<string | null>(null);
  // Where reading the mileage from the latest mileage photo stands; drives the hint (design §8).
  const [mileageRead, setMileageRead] = useState<PhotoRead>("idle");
  // Counts mileage photo picks, so a read of a replaced photo can tell it's stale.
  const latestPick = useRef(0);

  const submit = useMutation({
    mutationFn: () =>
      createClaim(
        toClaimCreate(draft, Intl.DateTimeFormat().resolvedOptions().timeZone),
      ),
    onSuccess: (claim) => {
      clearDraft(userId);
      queryClient.invalidateQueries({ queryKey: ["claims"] });
      navigate(`/claims/${claim.id}`);
    },
  });

  // What's still missing before Submit. Listed above the button while it's disabled (design §8).
  const problems = validateStep2(draft);

  function back() {
    intake.setStep(1);
    window.scrollTo(0, 0);
  }

  // Several photos picked at once each upload on their own; one that can't be opened shows the
  // message, and the others carry on.
  function onDamagePhotos(files: File[]) {
    setDamageError(null);
    for (const file of files) {
      addPhoto(file, "damage").catch(() => setDamageError(CANT_OPEN_PHOTO));
    }
  }

  // The same shape as step 1's onVinPhoto, with OCR only (mileage has no barcode): work out the
  // mileage, then act once, unless a newer mileage photo was picked meanwhile.
  async function onMileagePhoto(file: File) {
    setMileageError(null);
    addPhoto(file, "mileage").catch(() => setMileageError(CANT_OPEN_PHOTO));
    const pick = ++latestPick.current;
    setMileageRead("reading");

    let mileage: number | null = null;
    try {
      mileage = extractMileage(
        await recognizeText(await downscaleForOcr(file)),
      );
    } catch {
      // OCR failed: mileage stays null, and the hint asks the tech to type it.
    }

    if (pick !== latestPick.current) return; // a stale read changes nothing
    if (mileage === null) {
      setMileageRead("failed");
      return;
    }
    intake.fillEmptyFields({ mileage: String(mileage) });
    setMileageRead("idle");
  }

  const damagePhotos = draft.photos.filter((p) => p.kind === "damage");
  const mileagePhoto = draft.photos.find((p) => p.kind === "mileage");
  const labels = options.data?.damage_labels ?? [];

  return (
    <section className="grid gap-4">
      <h2 className="text-lg font-medium">Step 2 of 2: Photos</h2>

      <Card>
        <CardHeader>
          <CardTitle>Damage photos</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          {/* Without the labels, no damage photo can get a description (design §8). */}
          {options.isError && (
            <Alert variant="destructive">
              <AlertDescription>
                Couldn't load the damage descriptions.
              </AlertDescription>
              <AlertAction>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => options.refetch()}
                >
                  Retry
                </Button>
              </AlertAction>
            </Alert>
          )}
          {damagePhotos.map((photo) => (
            <PhotoCard
              key={photo.localId}
              photo={photo}
              onRetry={() => retryPhoto(photo.localId)}
              onRepick={(file) =>
                repickPhoto(photo.localId, file).catch(() =>
                  setDamageError(CANT_OPEN_PHOTO),
                )
              }
              onRemove={() => removePhoto(photo.localId)}
            >
              <div className="grid gap-1.5">
                <Label htmlFor={`description-${photo.localId}`}>
                  Description
                </Label>
                <Combobox
                  items={labels}
                  value={photo.description || null}
                  onValueChange={(label: string | null) =>
                    setDescription(photo.localId, label ?? "")
                  }
                  autoHighlight
                >
                  <ComboboxInput
                    id={`description-${photo.localId}`}
                    className="w-full"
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
            </PhotoCard>
          ))}
          <Label htmlFor="damage_photos" className="sr-only">
            Damage photos
          </Label>
          <PhotoPicker
            id="damage_photos"
            buttonText="Add damage photos"
            multiple
            onPick={onDamagePhotos}
            error={damageError ?? undefined}
          />
          {damageError && (
            <p id="damage_photos-error" className="text-sm text-destructive">
              {damageError}
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Mileage (optional)</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <PhotoSlot
            id="mileage_photo"
            label="Mileage photo"
            photo={mileagePhoto}
            error={mileageError ?? undefined}
            onPick={onMileagePhoto}
            onRetry={() => mileagePhoto && retryPhoto(mileagePhoto.localId)}
            onRepick={(file) =>
              mileagePhoto &&
              repickPhoto(mileagePhoto.localId, file).catch(() =>
                setMileageError(CANT_OPEN_PHOTO),
              )
            }
            onRemove={() => mileagePhoto && removePhoto(mileagePhoto.localId)}
          />
          <div className="grid gap-1.5">
            <Label htmlFor="mileage">Mileage</Label>
            <PhotoReadHint
              read={mileageRead}
              what="mileage"
              fieldEmpty={draft.fields.mileage.trim() === ""}
            />
            <Input
              id="mileage"
              inputMode="numeric"
              value={draft.fields.mileage}
              onChange={(e) => intake.setField("mileage", e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      {problems.length > 0 && (
        <ul
          id="submit-missing"
          className="list-disc pl-5 text-sm text-muted-foreground"
        >
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
      {submit.error && (
        <Alert variant="destructive">
          <AlertDescription>{submit.error.message}</AlertDescription>
        </Alert>
      )}
      <div className="flex justify-between gap-2">
        <Button variant="outline" onClick={back}>
          Back
        </Button>
        <Button
          onClick={() => submit.mutate()}
          disabled={problems.length > 0 || submit.isPending}
          aria-describedby={problems.length > 0 ? "submit-missing" : undefined}
        >
          Submit
        </Button>
      </div>
    </section>
  );
}
