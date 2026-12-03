import { useRef } from "react";
import type { PhotoKind } from "../api/types";
import { newLocalId, type DraftPhoto } from "../intake/draft";
import { makeThumbnail } from "./image";
import { uploadPhoto } from "./upload";

/**
 * Changes the caller's photo list. It takes an update function, (photos) => photos, which runs
 * on the latest list: React's own `useState` setter is one of these.
 */
export type SetPhotos = (
  update: (photos: DraftPhoto[]) => DraftPhoto[],
) => void;

/**
 * Picked photos and their uploads (design §8, §9): add, upload, retry, pick again, remove, label.
 * It doesn't decide where the list lives: the caller owns it and passes `setPhotos`. Intake keeps
 * its list in the saved draft, "add photos" in memory.
 */
export function usePhotoList(setPhotos: SetPhotos) {
  // Picked files by localId. A File can't be saved in localStorage, so these live only in
  // memory: a reload loses them, and that's why a photo without a key needs picking again.
  const files = useRef(new Map<string, File>());

  // Changes one photo, found by localId, starting from the latest state (not a snapshot from
  // when an upload began). If the photo was removed or replaced meanwhile, nothing changes.
  function updatePhoto(localId: string, change: Partial<DraftPhoto>) {
    setPhotos((photos) =>
      photos.map((p) => (p.localId === localId ? { ...p, ...change } : p)),
    );
  }

  function setDescription(localId: string, description: string) {
    updatePhoto(localId, { description });
  }

  function removePhoto(localId: string) {
    files.current.delete(localId);
    setPhotos((photos) => photos.filter((p) => p.localId !== localId));
  }

  /** Empties the list, and forgets the picked files. */
  function clear() {
    files.current.clear();
    setPhotos(() => []);
  }

  /**
   * Adds a picked photo and uploads it. Resolves to the photo as it ends up: uploaded or failed.
   * 1. Make its thumbnail, and keep the file in `files` under a new localId.
   * 2. Add it to the list as "uploading". A new "vin" or "mileage" photo replaces the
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
    setPhotos((photos) => {
      const kept =
        kind === "damage" ? photos : photos.filter((p) => p.kind !== kind);
      return [...kept, photo];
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
    addPhoto,
    retryPhoto,
    repickPhoto,
    removePhoto,
    setDescription,
    clear,
  };
}
