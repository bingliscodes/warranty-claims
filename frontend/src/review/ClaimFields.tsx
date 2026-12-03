import {
  useMutation,
  useQueryClient,
  type UseMutationResult,
} from "@tanstack/react-query";
import { useState, type ChangeEvent, type ReactNode } from "react";
import { updateClaim } from "@/api/client";
import type { ClaimDetail, ClaimStatus, ClaimUpdate } from "@/api/types";
import {
  CompanyInput,
  Field,
  invalid,
  StateInput,
} from "@/components/ClaimInputs";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { IntakeFields } from "@/intake/draft";
import type { Step1Errors } from "@/intake/validate";
import { US_STATES } from "@/lib/usStates";
import { changedFields, claimToFields, formErrors } from "./claimForm";
import { STATUS_LABELS, STATUSES } from "./status";

// The order fields appear on screen, so Save can focus the first one with a problem.
const SCREEN_ORDER: (keyof IntakeFields)[] = [
  "warranty_company",
  "claim_number",
  "contract_number",
  "customer_first_name",
  "customer_last_name",
  "customer_phone",
  "customer_address",
  "customer_city",
  "customer_state",
  "customer_zip",
  "vin",
  "vehicle_year",
  "vehicle_make",
  "vehicle_model",
  "mileage",
];

type SaveMutation = UseMutationResult<ClaimDetail, Error, Partial<ClaimUpdate>>;

/** The claim's fields (design §9): a form for reviewers, a read-only list for techs. */
export default function ClaimFields({
  claim,
  editable,
  companies,
}: {
  claim: ClaimDetail;
  editable: boolean;
  companies: string[];
}) {
  if (!editable) return <ReadOnlyFields claim={claim} />;
  return <ReviewerFields claim={claim} companies={companies} />;
}

function ReviewerFields({
  claim,
  companies,
}: {
  claim: ClaimDetail;
  companies: string[];
}) {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (body: Partial<ClaimUpdate>) => updateClaim(claim.id, body),
    onSuccess: (updated) => {
      // The page shows the saved claim straight away; the list refetches when next opened.
      queryClient.setQueryData(["claim", claim.id], updated);
      queryClient.invalidateQueries({ queryKey: ["claims"] });
    },
  });
  // A save changes updated_at, so the form starts over from the saved claim. The mutation lives
  // out here, so "Saved" and a failure's message survive that restart.
  return (
    <ReviewerForm
      key={claim.updated_at}
      claim={claim}
      companies={companies}
      save={save}
    />
  );
}

function ReviewerForm({
  claim,
  companies,
  save,
}: {
  claim: ClaimDetail;
  companies: string[];
  save: SaveMutation;
}) {
  const [fields, setFields] = useState(() => claimToFields(claim));
  const [status, setStatus] = useState<ClaimStatus>(claim.status);
  // Errors appear after the first Save, then follow the fields as they're fixed, as in intake.
  const [showErrors, setShowErrors] = useState(false);
  const errors: Step1Errors = showErrors ? formErrors(fields) : {};

  const changes = changedFields(claim, fields, status);
  const nothingChanged = Object.keys(changes).length === 0;

  function setField(name: keyof IntakeFields, value: string) {
    setFields((f) => ({ ...f, [name]: value }));
  }

  function onSave() {
    const problems = formErrors(fields);
    const first = SCREEN_ORDER.find((name) => problems[name]);
    if (first) {
      setShowErrors(true);
      document.getElementById(first)?.focus();
      return;
    }
    save.mutate(changes);
  }

  // The props every plain text input shares: its value, each change, and its error state.
  const field = (name: keyof IntakeFields) => ({
    id: name,
    value: fields[name],
    onChange: (e: ChangeEvent<HTMLInputElement>) =>
      setField(name, e.target.value),
    ...invalid(name, errors),
  });

  return (
    <section className="grid gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Claim</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label id="status-label">Status</Label>
            <Select
              items={STATUS_LABELS}
              value={status}
              onValueChange={(value) => value && setStatus(value)}
            >
              <SelectTrigger aria-labelledby="status-label" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Field
            id="warranty_company"
            label="Warranty company"
            error={errors.warranty_company}
          >
            <CompanyInput
              id="warranty_company"
              companies={companies}
              value={fields.warranty_company}
              onChange={(value) => setField("warranty_company", value)}
              errors={errors}
            />
          </Field>
          <Field id="claim_number" label="Claim number">
            <Input {...field("claim_number")} />
          </Field>
          <Field id="contract_number" label="Contract number">
            <Input {...field("contract_number")} />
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
            <StateInput
              id="customer_state"
              value={fields.customer_state}
              onChange={(code) => setField("customer_state", code)}
              errors={errors}
            />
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
          <Field
            id="vin"
            label="VIN"
            error={errors.vin}
            className="sm:col-span-2"
          >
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
          <Field id="mileage" label="Mileage" error={errors.mileage}>
            <Input {...field("mileage")} inputMode="numeric" />
          </Field>
        </CardContent>
      </Card>

      {save.error && (
        <Alert variant="destructive">
          <AlertDescription>{save.error.message}</AlertDescription>
        </Alert>
      )}
      <div className="flex items-center justify-end gap-3">
        {save.isSuccess && nothingChanged && (
          <p role="status" className="text-sm text-muted-foreground">
            Saved
          </p>
        )}
        <Button onClick={onSave} disabled={nothingChanged || save.isPending}>
          Save
        </Button>
      </div>
    </section>
  );
}

/** "6085550134" → "(608) 555-0134". Anything that isn't 10 digits shows as stored. */
function formatPhone(digits: string): string {
  const m = /^(\d{3})(\d{3})(\d{4})$/.exec(digits);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : digits;
}

/** What a tech sees: the same fields, as text. Blank optional fields show "—". */
function ReadOnlyFields({ claim }: { claim: ClaimDetail }) {
  const f = claim.form_data;
  const state = US_STATES.find((s) => s.code === f.customer_state);
  return (
    <section className="grid gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Claim</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2">
            <Item label="Warranty company">{claim.warranty_company}</Item>
            <Item label="Claim number">{claim.claim_number ?? "—"}</Item>
            <Item label="Contract number">{f.contract_number ?? "—"}</Item>
          </dl>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Customer</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2">
            <Item label="First name">{claim.customer_first_name}</Item>
            <Item label="Last name">{claim.customer_last_name}</Item>
            <Item label="Phone">{formatPhone(f.customer_phone)}</Item>
            <Item label="Address">{f.customer_address}</Item>
            <Item label="City">{f.customer_city}</Item>
            <Item label="State">{state?.name ?? f.customer_state}</Item>
            <Item label="ZIP">{f.customer_zip}</Item>
          </dl>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Vehicle</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2">
            <Item label="VIN" className="sm:col-span-2">
              {claim.vin}
            </Item>
            <Item label="Year">{f.vehicle_year}</Item>
            <Item label="Make">{f.vehicle_make}</Item>
            <Item label="Model">{f.vehicle_model}</Item>
            <Item label="Mileage">
              {f.mileage === null ? "—" : f.mileage.toLocaleString("en-US")}
            </Item>
          </dl>
        </CardContent>
      </Card>
    </section>
  );
}

function Item({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`grid gap-0.5 ${className ?? ""}`}>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
