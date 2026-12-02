import { emptyDraft, type DraftPhoto, type IntakeDraft, type IntakeFields } from "../intake/draft";

/** An uploaded damage photo, as a draft holds it. `over` replaces any of its fields. */
export const draftPhoto = (over: Partial<DraftPhoto> = {}): DraftPhoto => ({
  localId: "a",
  kind: "damage",
  status: "uploaded",
  key: "uploads/7/a.jpg",
  description: "Roof Rails",
  thumbnail: "data:a",
  originalFilename: "a.jpg",
  needsRepick: false,
  ...over,
});

/**
 * A draft that passes step 1 and step 2: made-up customer, the sample VIN, an uploaded VIN photo
 * and one uploaded, described damage photo. `fields` replaces any of its fields.
 */
export function filledDraft(
  fields: Partial<IntakeFields> = {},
  opts: { withVinPhoto?: boolean } = {},
): IntakeDraft {
  const vinPhoto = draftPhoto({
    localId: "vin",
    kind: "vin",
    key: "uploads/7/vin.jpg",
    description: "",
    originalFilename: "vin.jpg",
  });
  const damagePhoto = draftPhoto({
    localId: "d",
    key: "uploads/7/d.jpg",
    originalFilename: "d.jpg",
  });
  return {
    ...emptyDraft(),
    fields: {
      ...emptyDraft().fields,
      warranty_company: "Assurant",
      customer_first_name: "Jane",
      customer_last_name: "Smith",
      customer_phone: "(608) 555-0134",
      customer_address: "100 Main St",
      customer_city: "Cary",
      customer_state: "NC",
      customer_zip: "27519",
      vin: "1M8GDM9AXKP042788",
      vehicle_year: "2024",
      vehicle_make: "Honda",
      vehicle_model: "Civic",
      ...fields,
    },
    photos: opts.withVinPhoto === false ? [damagePhoto] : [vinPhoto, damagePhoto],
  };
}
