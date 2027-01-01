import { useLayoutEffect } from "react";
import { keepLoading } from "../project/prepare.ts";

/** A project that opens with this panel waits for it behind the loading screen. */
export function StillLoading() {
  useLayoutEffect(() => keepLoading(), []);
  return null;
}
