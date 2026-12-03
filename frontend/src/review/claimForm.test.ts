import type { ClaimDetail } from "../api/types";
import { changedFields, claimToFields } from "./claimForm";

const claim: ClaimDetail = {
  id: 7, status: "submitted", created_at: "2026-11-13T15:00:00Z", updated_at: "2026-11-13T15:00:00Z",
  warranty_company: "Assurant", customer_first_name: "Jane", customer_last_name: "Smith", vin: "1M8GDM9AXKP042788",
  claim_number: null, submission_tz: "America/New_York", unread: false, owner: { id: 3, name: "Tess", role: "tech" },
  form_data: { customer_phone: "6085550134", customer_address: "100 Main St", customer_city: "Cary", customer_state: "NC",
    customer_zip: "27519", vehicle_year: 2024, vehicle_make: "Honda", vehicle_model: "Civic", mileage: null, contract_number: null },
};

test("nothing changed sends nothing", () => {
  expect(changedFields(claim, claimToFields(claim), "submitted")).toEqual({});
});

test("sends the status and a typed claim number", () => {
  const fields = { ...claimToFields(claim), claim_number: "AUTH-51" };
  expect(changedFields(claim, fields, "approved")).toEqual({ status: "approved", claim_number: "AUTH-51" });
});

test("a cleared claim number is sent as null", () => {
  const saved = { ...claim, claim_number: "AUTH-51" };
  const fields = { ...claimToFields(saved), claim_number: "" };
  expect(changedFields(saved, fields, "submitted")).toEqual({ claim_number: null });
});

// Design §9: the form_data fields go together, whole, if any of them changed.
test("one changed form field sends the whole form_data", () => {
  const fields = { ...claimToFields(claim), customer_city: "Apex" };
  expect(changedFields(claim, fields, "submitted")).toEqual({ form_data: { ...claim.form_data, customer_city: "Apex" } });
});

// The same values written another way, as the intake form accepts them, aren't a change.
test("values that clean up to the saved ones aren't a change", () => {
  const fields = { ...claimToFields(claim), customer_phone: "+1 (608) 555-0134", customer_state: "North Carolina",
    vin: "1m8gdm9axkp042788" };
  expect(changedFields(claim, fields, "submitted")).toEqual({});
});
