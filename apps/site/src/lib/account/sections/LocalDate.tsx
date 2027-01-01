import { useSyncExternalStore } from "react";

const never = () => () => {};

/** A day the way the browser writes it, which the server can't know. */
export function LocalDate({ date, long = false }: { date: string; long?: boolean }) {
  const dateStyle = long ? "long" : undefined;
  return useSyncExternalStore(
    never,
    () => new Date(date).toLocaleDateString(undefined, { dateStyle }),
    () => new Date(date).toLocaleDateString("en-US", { dateStyle, timeZone: "UTC" }),
  );
}
