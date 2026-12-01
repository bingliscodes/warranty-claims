import { useEffect, useState } from "react";

/**
 * `value`, but only once it has stopped changing for `ms` milliseconds.
 * Each change restarts the wait, so typing "smith" gives one update, not five.
 */
export function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer); // a newer value cancels the pending one
  }, [value, ms]);
  return settled;
}
