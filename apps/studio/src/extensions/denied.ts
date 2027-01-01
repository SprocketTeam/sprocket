import type { Extension } from "@sprocket/lang";

type Check = (id: string, extension: Extension) => string | undefined;

let check: Check = () => undefined;

// Set by installed.ts; the runner can't import it without a cycle.
export const setDeniedCheck = (next: Check) => {
  check = next;
};

export const deniedFor = (id: string, extension: Extension) => check(id, extension);
