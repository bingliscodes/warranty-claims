import { useQuery } from "@tanstack/react-query";
import {
  useEffect,
  useState,
  useRef,
  type ChangeEvent,
  type ReactNode,
} from "react";
import { decodeVin } from "@/api/client";
import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
} from "@/components/ui/autocomplete";
import {
  CANT_OPEN_PHOTO,
  PhotoReadHint,
  PhotoSlot,
  type PhotoRead,
} from "@/components/PhotoSlot";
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
import { toStateCode, US_STATES } from "@/lib/usStates";
import { isValidVin, normalizeVin, vinFromBarcode } from "@/lib/vin";
import type { IntakeFields } from "./draft";
import type { Intake } from "./IntakePage";
import { validateStep1, type Step1Errors } from "./validate";
import { readBarcodeTexts } from "@/barcode/zxing";

type UsState = (typeof US_STATES)[number];

// The order fields appear on screen, so Next can focus the first one with a problem.
const SCREEN_ORDER: (keyof Step1Errors)[] = [
  "warranty_company",
  "customer_first_name",
  "customer_last_name",
  "customer_phone",
  "customer_address",
  "customer_city",
  "customer_state",
  "customer_zip",
  "vin_photo",
  "vin",
  "vehicle_year",
  "vehicle_make",
  "vehicle_model",
];

// Typing "nc" finds North Carolina by its code; typing "caro" finds both Carolinas by name.
function matchesState(state: UsState, query: string): boolean {
  const q = query.trim().toLowerCase();
  return state.code.toLowerCase() === q || state.name.toLowerCase().includes(q);
}

/** Step 1: the warranty company, the customer and the vehicle (design §8). */
export default function CustomerVehicleStep({
  intake,
  companies,
}: {
  intake: Intake;
  companies: string[];
}) {
  const { draft, setField, setStep, fillEmptyFields, addPhoto } = intake;
  useVinPrefill(draft.fields.vin, fillEmptyFields);
  // A picked photo that couldn't be opened (CANT_OPEN_PHOTO), until the next pick.
  const [photoError, setPhotoError] = useState<string | null>(null);
  // Where reading a VIN from the latest VIN photo stands; drives the hint above the VIN field.
  const [vinRead, setVinRead] = useState<PhotoRead>("idle");

  // Errors appear after the first Next, then follow the fields as the tech fixes them (design §8).
  const [showErrors, setShowErrors] = useState(false);
  const errors = showErrors ? validateStep1(draft) : {};

  function next() {
    const problems = validateStep1(draft);
    const first = SCREEN_ORDER.find((name) => problems[name]);
    if (first) {
      setShowErrors(true);
      // Focusing scrolls the phone to the field, which may be far above the Next button.
      document.getElementById(first)?.focus();
      return;
    }
    setStep(2);
    window.scrollTo(0, 0);
  }

  // Counts VIN photo picks, so a read of a replaced photo can tell it's stale.
  const latestPick = useRef(0);

  /**
   * The tech picked a VIN photo (design §8). Upload it, and read the VIN from its barcode:
   * - addPhoto runs alongside and only rejects when the photo can't be opened.
   * - The barcode read gets the original file: a small code needs every pixel.
   * - A newer pick wins: if another VIN photo was picked meanwhile, this read changes nothing.
   * - The hint above the VIN field follows the read: "reading", then "idle" or "failed".
   */
  async function onVinPhoto(file: File) {
    setPhotoError(null);
    addPhoto(file, "vin").catch(() => setPhotoError(CANT_OPEN_PHOTO));
    const pick = ++latestPick.current;
    setVinRead("reading");

    let vin: string | null = null;
    // Barcode read
    try {
      const texts = await readBarcodeTexts(file);
      for (const text of texts) {
        vin = vinFromBarcode(text);
        if (vin !== null) break;
      }
    } catch {
      // Barcode read failed: vin stays null, and the hint asks the tech to type it.
    }

    // Guard against stale read
    if (pick !== latestPick.current) return;

    if (vin === null) {
      setVinRead("failed");
      return;
    }

    fillEmptyFields({ vin });
    setVinRead("idle");
  }

  const vinPhoto = draft.photos.find((p) => p.kind === "vin");

  // The props every plain text input shares: its value, saving each change, and its error state.
  const field = (name: keyof IntakeFields) => ({
    id: name,
    value: draft.fields[name],
    onChange: (e: ChangeEvent<HTMLInputElement>) =>
      setField(name, e.target.value),
    ...invalid(name, errors),
  });

  const state = US_STATES.find(
    (s) => s.code === toStateCode(draft.fields.customer_state),
  );

  return (
    <section className="grid gap-4">
      <h2 className="text-lg font-medium">Step 1 of 2: Customer & vehicle</h2>

      <Card>
        <CardContent>
          <Field
            id="warranty_company"
            label="Warranty company"
            error={errors.warranty_company}
          >
            <Autocomplete
              items={companies}
              value={draft.fields.warranty_company}
              onValueChange={(value) => setField("warranty_company", value)}
            >
              <AutocompleteInput
                id="warranty_company"
                {...invalid("warranty_company", errors)}
              />
              <AutocompleteContent>
                <AutocompleteList>
                  {(name: string) => (
                    <AutocompleteItem key={name} value={name}>
                      {name}
                    </AutocompleteItem>
                  )}
                </AutocompleteList>
              </AutocompleteContent>
            </Autocomplete>
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Customer</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field
            id="customer_first_name"
            label="First name"
            error={errors.customer_first_name}
          >
            <Input {...field("customer_first_name")} />
          </Field>
          <Field
            id="customer_last_name"
            label="Last name"
            error={errors.customer_last_name}
          >
            <Input {...field("customer_last_name")} />
          </Field>
          <Field
            id="customer_phone"
            label="Phone"
            error={errors.customer_phone}
          >
            <Input {...field("customer_phone")} inputMode="tel" />
          </Field>
          <Field
            id="customer_address"
            label="Address"
            error={errors.customer_address}
          >
            <Input {...field("customer_address")} />
          </Field>
          <Field id="customer_city" label="City" error={errors.customer_city}>
            <Input {...field("customer_city")} />
          </Field>
          <Field
            id="customer_state"
            label="State"
            error={errors.customer_state}
          >
            <Combobox
              items={US_STATES}
              value={state ?? null}
              onValueChange={(picked: UsState | null) =>
                setField("customer_state", picked?.code ?? "")
              }
              itemToStringLabel={(s: UsState) => s.name}
              filter={matchesState}
              autoHighlight
            >
              <ComboboxInput
                id="customer_state"
                className="w-full"
                {...invalid("customer_state", errors)}
              />
              <ComboboxContent>
                <ComboboxEmpty>No state matches</ComboboxEmpty>
                <ComboboxList>
                  {(s: UsState) => (
                    <ComboboxItem key={s.code} value={s}>
                      {s.name}
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          </Field>
          <Field id="customer_zip" label="ZIP" error={errors.customer_zip}>
            <Input {...field("customer_zip")} inputMode="numeric" />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Vehicle</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <PhotoSlot
              id="vin_photo"
              label="VIN photo"
              photo={vinPhoto}
              error={photoError ?? errors.vin_photo}
              onPick={onVinPhoto}
              onRetry={() => vinPhoto && intake.retryPhoto(vinPhoto.localId)}
              onRepick={(file) =>
                vinPhoto &&
                intake
                  .repickPhoto(vinPhoto.localId, file)
                  .catch(() => setPhotoError(CANT_OPEN_PHOTO))
              }
            />
          </div>
          <Field
            id="vin"
            label="VIN"
            error={errors.vin}
            className="sm:col-span-2"
          >
            <PhotoReadHint
              read={vinRead}
              what="VIN"
              fieldEmpty={draft.fields.vin.trim() === ""}
            />
            <Input
              {...field("vin")}
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
            />
          </Field>
          <Field id="vehicle_year" label="Year" error={errors.vehicle_year}>
            <Input {...field("vehicle_year")} inputMode="numeric" />
          </Field>
          <Field id="vehicle_make" label="Make" error={errors.vehicle_make}>
            <Input {...field("vehicle_make")} />
          </Field>
          <Field id="vehicle_model" label="Model" error={errors.vehicle_model}>
            <Input {...field("vehicle_model")} />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Optional</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field id="claim_number" label="Claim number">
            <Input {...field("claim_number")} />
          </Field>
          <Field id="contract_number" label="Contract number">
            <Input {...field("contract_number")} />
          </Field>
        </CardContent>
      </Card>

      <Button onClick={next} className="w-full sm:w-auto sm:justify-self-end">
        Next
      </Button>
    </section>
  );
}

/**
 * Looks up year, make and model once the VIN is valid, and fills the ones still blank (design §8).
 * The answer is cached per VIN (the query key). If the tech changes the VIN before it arrives,
 * `data` belongs to the new VIN, so an old VIN's answer is never used. A failure shows nothing.
 */
function useVinPrefill(
  vinField: string,
  fillEmptyFields: Intake["fillEmptyFields"],
) {
  const vin = normalizeVin(vinField);
  const { data } = useQuery({
    queryKey: ["vin-decode", vin],
    queryFn: () => decodeVin(vin),
    enabled: isValidVin(vin),
    retry: false, // the backend already gives vPIC a short timeout, and the tech can type instead
    staleTime: Infinity, // a VIN's year, make and model never change
  });

  useEffect(() => {
    if (!data) return;
    const found: Partial<IntakeFields> = {};
    if (data.year !== null) found.vehicle_year = String(data.year);
    if (data.make !== null) found.vehicle_make = data.make;
    if (data.model !== null) found.vehicle_model = data.model;
    fillEmptyFields(found);
    // Only a new answer should fill. fillEmptyFields is a new function every render, so listing
    // it would refill after every keystroke, undoing a field the tech just cleared.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
}

// Marks an input invalid and points screen readers at its message, when it has an error.
function invalid(name: keyof Step1Errors, errors: Step1Errors) {
  return errors[name]
    ? { "aria-invalid": true, "aria-describedby": `${name}-error` }
    : {};
}

/** A label, the input passed as children, and the field's error message under it. */
function Field({
  id,
  label,
  error,
  className,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`grid gap-1.5 ${className ?? ""}`}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
