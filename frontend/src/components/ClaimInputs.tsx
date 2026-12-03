// Form pieces shared by intake's step 1 and the reviewer's claim form (Task 16).

import type { ReactNode } from "react";
import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
} from "@/components/ui/autocomplete";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { Label } from "@/components/ui/label";
import { toStateCode, US_STATES } from "@/lib/usStates";

type UsState = (typeof US_STATES)[number];

/** A form's errors: one message per field that has a problem. */
type Errors = Partial<Record<string, string>>;

// Marks an input invalid and points screen readers at its message, when it has an error.
export function invalid(name: string, errors: Errors) {
  return errors[name]
    ? { "aria-invalid": true, "aria-describedby": `${name}-error` }
    : {};
}

/** A label, the input passed as children, and the field's error message under it. */
export function Field({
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

/** The warranty company: free text, suggesting the names already used (design §7). */
export function CompanyInput({
  id,
  companies,
  value,
  onChange,
  errors,
}: {
  id: string;
  companies: string[];
  value: string;
  onChange: (value: string) => void;
  errors: Errors;
}) {
  return (
    <Autocomplete items={companies} value={value} onValueChange={onChange}>
      <AutocompleteInput id={id} {...invalid(id, errors)} />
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
  );
}

// Typing "nc" finds North Carolina by its code; typing "caro" finds both Carolinas by name.
function matchesState(state: UsState, query: string): boolean {
  const q = query.trim().toLowerCase();
  return state.code.toLowerCase() === q || state.name.toLowerCase().includes(q);
}

/** A searchable state dropdown. `value` is what the form holds; picking one sets its code. */
export function StateInput({
  id,
  value,
  onChange,
  errors,
}: {
  id: string;
  value: string;
  onChange: (code: string) => void;
  errors: Errors;
}) {
  const state = US_STATES.find((s) => s.code === toStateCode(value));
  return (
    <Combobox
      items={US_STATES}
      value={state ?? null}
      onValueChange={(picked: UsState | null) => onChange(picked?.code ?? "")}
      itemToStringLabel={(s: UsState) => s.name}
      filter={matchesState}
      autoHighlight
    >
      <ComboboxInput id={id} className="w-full" {...invalid(id, errors)} />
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
  );
}
