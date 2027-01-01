export type Variant = "primary" | "outline" | "ghost" | "link";
export type Size = "default" | "lg" | "sm" | "xs";

export function btnClass(variant: Variant, size: Size, icon: boolean, className = "") {
  return [
    "sp-err-btn",
    `sp-err-${variant}`,
    size !== "default" && `sp-err-${size}`,
    icon && "ic",
    className,
  ]
    .filter(Boolean)
    .join(" ");
}
