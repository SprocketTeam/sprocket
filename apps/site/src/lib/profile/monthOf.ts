export const monthOf = (when: string | number) =>
  new Date(when).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
