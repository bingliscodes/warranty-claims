// A number with thousands commas ("45,210") or a plain run of digits ("1599").
const NUMBER = /\d{1,3}(?:,\d{3})+|\d+/g;

/** The mileage in OCR text (the largest number of at most 7 digits), or null. */
export function extractMileage(text: string): number | null {
  const numbers = text.match(NUMBER) ?? [];

  const mileages = numbers
    .map((num) => Number(num.replaceAll(",", "")))
    .filter((num) => num < 10_000_000);

  if (mileages.length === 0) return null;

  return Math.max(...mileages);
}
