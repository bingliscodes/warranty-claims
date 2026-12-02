import { toStateCode } from "../lib/usStates";
import { draftPhoto, filledDraft } from "../test/fixtures";
import { toClaimCreate, validateStep1, validateStep2 } from "./validate";

test("step 1 rules", () => {
  expect(validateStep1(filledDraft())).toEqual({});
  const bad = filledDraft({
    customer_zip: "2751",
    customer_phone: "608555013",
    vehicle_year: "26",
    customer_state: "Carolina",
    vin: "1M8GDM9AXKPO42788",
  });
  expect(Object.keys(validateStep1(bad)).sort()).toEqual([
    "customer_phone",
    "customer_state",
    "customer_zip",
    "vehicle_year",
    "vin",
  ]);
  expect(validateStep1(filledDraft({ customer_city: " " }))).toEqual({ customer_city: "Required" });
  expect(validateStep1(filledDraft({}, { withVinPhoto: false }))).toHaveProperty("vin_photo");
});

// toClaimCreate sends normalizeVin(vin), so step 1 must judge that, not the raw text.
test("a VIN typed in lowercase with a stray space passes", () => {
  expect(validateStep1(filledDraft({ vin: "1m8gdm9axkp042788 " }))).toEqual({});
});

// Design §7: iPhone autofill's "+1 (608) 555-0134" is accepted. Only a leading 1 is a country code.
test.each([
  ["+1 (608) 555-0134", true],
  ["2 (608) 555-0134", false],
])("phone %s is accepted: %s", (phone, accepted) => {
  expect("customer_phone" in validateStep1(filledDraft({ customer_phone: phone }))).toBe(!accepted);
});

// The backend allows 1900 to next year's models plus one (ClaimFormData._plausible_year).
test.each(["1899", String(new Date().getFullYear() + 3)])("year %s is out of range", (year) => {
  expect(validateStep1(filledDraft({ vehicle_year: year }))).toHaveProperty("vehicle_year");
});

test("state accepts a code or a name", () => {
  expect(toStateCode("north carolina")).toBe("NC");
  expect(toStateCode("nc")).toBe("NC");
  expect(toStateCode("Carolina")).toBeNull();
});

test("step 2 needs an uploaded, described damage photo", () => {
  const draft = filledDraft();
  expect(validateStep2(draft)).toEqual([]);
  draft.photos[1].description = " ";
  expect(validateStep2(draft)).not.toEqual([]);
});

// toClaimCreate sends only uploaded photos. If Submit were allowed now, this second damage photo
// would be left out of the claim without a word, and the server would accept the claim anyway.
test.each([
  ["uploading", "Wait for photos to finish uploading"],
  ["failed", "Retry, pick again, or remove the photos that failed"],
] as const)("step 2 blocks Submit while a photo is %s", (status, message) => {
  const draft = filledDraft();
  draft.photos.push(draftPhoto({ localId: "e", status, key: null }));
  expect(validateStep2(draft)).toEqual([message]);
});

test("payload mapping", () => {
  const draft = filledDraft({
    customer_phone: "+1 (608) 555-0134",
    customer_state: "North Carolina",
    vin: "1m8gdm9axkp042788 ",
  });
  const payload = toClaimCreate(draft, "America/Chicago");
  expect(payload).toMatchObject({
    vin: "1M8GDM9AXKP042788",
    submission_tz: "America/Chicago",
    claim_number: null,
    form_data: {
      customer_phone: "6085550134",
      customer_state: "NC",
      vehicle_year: 2024,
      mileage: null,
      contract_number: null,
    },
  });
  expect(payload.photos).toEqual([
    { key: "uploads/7/vin.jpg", kind: "vin", description: null, original_filename: "vin.jpg" },
    { key: "uploads/7/d.jpg", kind: "damage", description: "Roof Rails", original_filename: "d.jpg" },
  ]);
});

// A typed optional value must reach the payload. If it became null, the claim would still
// submit, and the mileage or number would be lost without anyone noticing.
test("typed optional values are sent", () => {
  const draft = filledDraft({ mileage: "45210", contract_number: "C-1", claim_number: "CL-9" });
  expect(toClaimCreate(draft, "America/Chicago")).toMatchObject({
    claim_number: "CL-9",
    form_data: { mileage: 45210, contract_number: "C-1" },
  });
});
