import { useEffect, useState } from "react";
import { usePhotoList } from "../photos/usePhotoList";
import {
  emptyDraft,
  loadDraft,
  saveDraft,
  type IntakeDraft,
  type IntakeFields,
} from "./draft";

/**
 * The intake draft for one tech: loaded on mount, saved on every change.
 * Task 14's screens read `draft` and call the functions below. The photo functions come from
 * the shared usePhotoList.
 */
export function useIntakeDraft(userId: number) {
  // The function form runs once, on the first render, so localStorage is read only then.
  const [draft, setDraft] = useState<IntakeDraft>(
    () => loadDraft(userId) ?? emptyDraft(),
  );

  // The photo steps are shared with "add photos" (design §9); here the list lives in the draft.
  const photos = usePhotoList((update) =>
    setDraft((d) => ({ ...d, photos: update(d.photos) })),
  );

  // Save after every change. On the first render this also saves loadDraft's
  // "uploading → failed" change, so it holds even if nothing else changes.
  useEffect(() => {
    saveDraft(userId, draft);
  }, [userId, draft]);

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

  function reset() {
    photos.clear();
    setDraft(emptyDraft());
  }

  return {
    draft,
    setField,
    fillEmptyFields,
    setStep,
    addPhoto: photos.addPhoto,
    retryPhoto: photos.retryPhoto,
    repickPhoto: photos.repickPhoto,
    removePhoto: photos.removePhoto,
    setDescription: photos.setDescription,
    reset,
  };
}
