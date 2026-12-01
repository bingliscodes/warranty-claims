import { useRef, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { DraftPhoto } from "@/intake/draft";
import { ALLOWED_PHOTO_TYPES } from "@/photos/upload";

/** Shown when a picked photo can't be opened, e.g. a HEIC file on a laptop (design §8). */
export const CANT_OPEN_PHOTO = "Couldn't open that photo. Use a JPEG or PNG.";

// No `capture` attribute, so iOS offers both the camera and the photo library (plan Task 14).
const ACCEPT = ALLOWED_PHOTO_TYPES.join(",");

/**
 * A button that opens the phone's photo picker. The file input itself is invisible: a styled
 * button is easier to tap, and the input keeps its `id` so a <Label> and Next's focus reach it.
 */
export function PhotoPicker({
  id,
  buttonText,
  multiple = false,
  onPick,
  error,
}: {
  id: string;
  buttonText: string;
  multiple?: boolean;
  onPick: (files: File[]) => void;
  error?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        id={id}
        type="file"
        accept={ACCEPT}
        multiple={multiple}
        tabIndex={-1}
        className="sr-only"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = ""; // so picking the same file again still counts as a change
          if (files.length > 0) onPick(files);
        }}
      />
      <Button
        type="button"
        variant="outline"
        className="w-full sm:w-auto"
        onClick={() => input.current?.click()}
      >
        {buttonText}
      </Button>
    </>
  );
}

const STATUS_BADGE = {
  uploading: <Badge variant="secondary">Uploading…</Badge>,
  uploaded: <Badge variant="outline">Uploaded</Badge>,
  failed: <Badge variant="destructive">Failed</Badge>,
};

/**
 * One photo in the draft: its thumbnail, status and actions.
 * - Retry: when the upload failed and the file is still in memory.
 * - Pick again: when a reload lost the file (`needsRepick`), so Retry can't work (design §8).
 * - Remove: only when `onRemove` is given (not for the required VIN photo).
 * `children` goes under the status, e.g. a damage photo's description.
 */
export function PhotoCard({
  photo,
  onRetry,
  onRepick,
  onRemove,
  children,
}: {
  photo: DraftPhoto;
  onRetry: () => void;
  onRepick: (file: File) => void;
  onRemove?: () => void;
  children?: ReactNode;
}) {
  const repickInput = useRef<HTMLInputElement>(null);
  return (
    <div className="flex gap-3 rounded-md border p-2">
      <img
        src={photo.thumbnail}
        alt=""
        className="size-16 shrink-0 rounded-sm object-cover"
      />
      <div className="grid min-w-0 flex-1 gap-2">
        <div className="flex items-center gap-2">
          {STATUS_BADGE[photo.status]}
          <span className="truncate text-sm text-muted-foreground">
            {photo.originalFilename}
          </span>
        </div>
        {children}
        <div className="flex flex-wrap gap-2">
          {photo.status === "failed" && !photo.needsRepick && (
            <Button type="button" size="sm" variant="outline" onClick={onRetry}>
              Retry
            </Button>
          )}
          {photo.needsRepick && (
            <>
              <input
                ref={repickInput}
                type="file"
                accept={ACCEPT}
                tabIndex={-1}
                aria-hidden
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) onRepick(file);
                }}
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => repickInput.current?.click()}
              >
                Pick again
              </Button>
            </>
          )}
          {onRemove && (
            <Button type="button" size="sm" variant="ghost" onClick={onRemove}>
              Remove
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/** A slot that holds at most one photo (VIN, mileage): label, the photo if any, and a picker. */
export function PhotoSlot({
  id,
  label,
  photo,
  error,
  onPick,
  onRetry,
  onRepick,
  onRemove,
}: {
  id: string;
  label: string;
  photo: DraftPhoto | undefined;
  error?: string;
  onPick: (file: File) => void;
  onRetry: () => void;
  onRepick: (file: File) => void;
  onRemove?: () => void;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      {photo && (
        <PhotoCard photo={photo} onRetry={onRetry} onRepick={onRepick} onRemove={onRemove} />
      )}
      <PhotoPicker
        id={id}
        buttonText={photo ? "Replace photo" : "Take or choose a photo"}
        onPick={(files) => onPick(files[0])}
        error={error}
      />
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** Where a photo read stands: not running, running, or finished without finding a value. */
export type PhotoRead = "idle" | "reading" | "failed";

/**
 * The grey line above a field that a photo can fill (design §8): "Reading…" while the photo is
 * read, then "Couldn't read…" if it found nothing. Shown only while the field is empty, so it
 * goes away as soon as the tech types. `what` is the field's name in the sentence, e.g. "VIN".
 */
export function PhotoReadHint({
  read,
  what,
  fieldEmpty,
}: {
  read: PhotoRead;
  what: string;
  fieldEmpty: boolean;
}) {
  if (!fieldEmpty || read === "idle") return null;
  return (
    // role="status" makes screen readers announce the change without moving focus.
    <p role="status" className="text-sm text-muted-foreground">
      {read === "reading"
        ? `Reading the ${what} from the photo…`
        : `Couldn't read the ${what} from the photo. Type it below.`}
    </p>
  );
}
