import { useEffect, useRef, useState } from "react";
import type { PhotoKind } from "../api/types";
import { makeThumbnail } from "../photos/image";
import { uploadPhoto } from "../photos/upload";
import {
  emptyDraft,
  loadDraft,
  newLocalId,
  saveDraft,
  type DraftPhoto,
  type IntakeDraft,
  type IntakeFields,
} from "./draft";

/**
 * The intake draft for one tech: loaded on mount, saved on every change.
 * Task 14's screens read `draft` and call the functions below.
 */
export function useIntakeDraft(userId: number) {
  // The function form runs once, on the first render, so localStorage is read only then.
  const [draft, setDraft] = useState<IntakeDraft>(
    () => loadDraft(userId) ?? emptyDraft(),
  );

  // Picked files by localId. A File can't be saved in localStorage, so these live only in
  // memory: a reload loses them, and that's why a photo without a key needs picking again.
  const files = useRef(new Map<string, File>());

  // Save after every change. On the first render this also saves loadDraft's
  // "uploading → failed" change, so it holds even if nothing else changes.
  useEffect(() => {
    saveDraft(userId, draft);
  }, [userId, draft]);

  // Changes one photo, found by localId, starting from the latest state (not a snapshot from
  // when an upload began). If the photo was removed or replaced meanwhile, nothing changes.
  function updatePhoto(localId: string, change: Partial<DraftPhoto>) {
    setDraft((d) => ({
      ...d,
      photos: d.photos.map((p) =>
        p.localId === localId ? { ...p, ...change } : p,
      ),
    }));
  }

  function setField(name: keyof IntakeFields, value: string) {
    setDraft((d) => ({ ...d, fields: { ...d.fields, [name]: value } }));
  }

  /**
   * Fills each given field, but only where the draft's value is blank (empty or only spaces)
   * right now. The barcode read and the VIN lookup answer after they start, and anything the tech
   * typed meanwhile must win (design §8). So the check reads the latest draft, `d` inside
   * setDraft, not `draft` from this render.
   */
  function fillEmptyFields(values: Partial<IntakeFields>) {
    setDraft((d) => {
      const fields = { ...d.fields };
      for (const [name, value] of Object.entries(values) as [
        keyof IntakeFields,
        string,
      ][]) {
        if (fields[name].trim() === "") fields[name] = value;
      }
      return { ...d, fields };
    });
  }

  function setStep(step: 1 | 2) {
    setDraft((d) => ({ ...d, step }));
  }

  function setDescription(localId: string, description: string) {
    updatePhoto(localId, { description });
  }

  function removePhoto(localId: string) {
    files.current.delete(localId);
    setDraft((d) => ({
      ...d,
      photos: d.photos.filter((p) => p.localId !== localId),
    }));
  }

  function reset() {
    files.current.clear();
    setDraft(emptyDraft());
  }

  /**
   * Adds a picked photo and uploads it. Resolves to the photo as it ends up: uploaded or failed.
   * 1. Make its thumbnail, and keep the file in `files` under a new localId.
   * 2. Add it to the draft as "uploading". A new "vin" or "mileage" photo replaces the
   *    existing photo of that kind; damage photos are added to the end.
   * 3. Upload it, then mark it "uploaded" with its key, or "failed" if the upload throws.
   */
  async function addPhoto(file: File, kind: PhotoKind): Promise<DraftPhoto> {
    const thumbnail = await makeThumbnail(file);
    const localId = newLocalId();
    files.current.set(localId, file);

    const photo: DraftPhoto = {
      localId,
      kind,
      status: "uploading",
      key: null,
      description: "",
      thumbnail,
      originalFilename: file.name,
      needsRepick: false,
    };
    setDraft((d) => {
      const kept =
        kind === "damage" ? d.photos : d.photos.filter((p) => p.kind !== kind);
      return { ...d, photos: [...kept, photo] };
    });

    try {
      const key = await uploadPhoto(file);
      updatePhoto(localId, { status: "uploaded", key });
      return { ...photo, status: "uploaded", key };
    } catch {
      updatePhoto(localId, { status: "failed" });
      return { ...photo, status: "failed" };
    }
  }

  /** Uploads a failed photo's file again. Does nothing if the file is gone (lost in a reload). */
  async function retryPhoto(localId: string): Promise<void> {
    const file = files.current.get(localId);
    if (!file) return;
    updatePhoto(localId, { status: "uploading" });

    try {
      const key = await uploadPhoto(file);
      updatePhoto(localId, { status: "uploaded", key });
    } catch {
      updatePhoto(localId, { status: "failed" });
    }
  }

  /**
   * "Pick again": the new file takes over the photo's slot, keeping its localId, place and
   * description (design §8). Then it uploads, like a retry.
   */
  async function repickPhoto(localId: string, file: File): Promise<void> {
    files.current.set(localId, file);
    const thumbnail = await makeThumbnail(file);
    updatePhoto(localId, {
      thumbnail,
      originalFilename: file.name,
      needsRepick: false,
    });

    await retryPhoto(localId);
  }

  return {
    draft,
    setField,
    fillEmptyFields,
    setStep,
    addPhoto,
    retryPhoto,
    repickPhoto,
    removePhoto,
    setDescription,
    reset,
  };
}
