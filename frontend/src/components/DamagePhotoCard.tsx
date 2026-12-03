import { PhotoCard } from "@/components/PhotoSlot";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { Label } from "@/components/ui/label";
import type { DraftPhoto } from "@/intake/draft";

/**
 * A picked damage photo with its "Description" dropdown of damage labels (design §8). Shared by
 * intake step 2 and "add photos".
 */
export function DamagePhotoCard({
  photo,
  labels,
  onDescription,
  onRetry,
  onRepick,
  onRemove,
}: {
  photo: DraftPhoto;
  labels: string[];
  /** The picked label, or "" when the box is cleared. */
  onDescription: (description: string) => void;
  onRetry: () => void;
  onRepick: (file: File) => void;
  onRemove: () => void;
}) {
  const inputId = `description-${photo.localId}`;
  return (
    <PhotoCard
      photo={photo}
      onRetry={onRetry}
      onRepick={onRepick}
      onRemove={onRemove}
    >
      <div className="grid gap-1.5">
        <Label htmlFor={inputId}>Description</Label>
        <Combobox
          items={labels}
          value={photo.description || null}
          onValueChange={(label: string | null) => onDescription(label ?? "")}
          autoHighlight
        >
          <ComboboxInput id={inputId} className="w-full" />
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
  );
}
