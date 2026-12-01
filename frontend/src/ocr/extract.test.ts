import { extractMileage } from "./extract";

test.each([
  ["ODO 1599 mi", 1599],
  ["TRIP A 245.3  ODO 45,210", 45210],
  ["12:45 72F\n45210", 45210],
  ["ODO 1,234,567", 1234567],
  ["CALL 6085551234", null],
  ["no digits", null],
])("extractMileage(%j)", (text, expected) => expect(extractMileage(text)).toBe(expected));
