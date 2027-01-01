// One look for every text box: plain inputs, groups with addons, number fields and value inputs.
export const fieldBox =
  "h-7 rounded-md border border-border transition-colors not-focus-within:hover-self:bg-input/50 dark:bg-input/30";

// The ring goes on the box, so an addon or button inside it never gets one of its own.
export const fieldFocus =
  "has-[[data-field-control]:focus-visible]:border-ring has-[[data-field-control]:focus-visible]:ring-2 has-[[data-field-control]:focus-visible]:ring-ring/30 has-aria-invalid:border-destructive has-aria-invalid:ring-2 has-aria-invalid:ring-destructive/20 dark:has-aria-invalid:border-destructive/50 dark:has-aria-invalid:ring-destructive/40";
