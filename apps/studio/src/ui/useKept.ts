import { useState } from "react";

/** The value, or the last non-null one while it's null, so a closing dialog keeps its content through the exit animation. */
export function useKept<T>(value: T): T {
  const [kept, setKept] = useState(value);
  if (value != null && value !== kept) setKept(value);
  return value ?? kept;
}
