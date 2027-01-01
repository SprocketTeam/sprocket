import type { ReactNode } from "react";

/** Whether a label or a disabled reason says anything. */
export function hasText(text: ReactNode) {
  return text !== undefined && text !== null && text !== false && text !== "";
}

/** A control is disabled when told so, or when given a reason it's disabled. */
export function isDisabled(disabled: boolean | undefined, disabledWhy: ReactNode) {
  return !!disabled || hasText(disabledWhy);
}

/** Lets a disabled menu row with a reason take the pointer, so its title shows on hover. */
export const withReason = (reason: ReactNode) =>
  hasText(reason) ? "data-disabled:pointer-events-auto disabled:pointer-events-auto" : "";
