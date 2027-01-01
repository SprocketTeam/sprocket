import { cn } from "@sprocket/ui/lib/utils";
import type { PropValue } from "../../../project/model.ts";

// Each variant's look when nothing styles it, then how it answers the mouse.
const LOOKS: Record<string, [string, string]> = {
  primary: ["bg-zinc-900 text-white", "hover:bg-zinc-800 active:bg-zinc-700"],
  secondary: ["bg-zinc-100 text-zinc-900", "hover:bg-zinc-200 active:bg-zinc-300"],
  outline: [
    "border border-zinc-300 bg-white text-zinc-900",
    "hover:bg-zinc-100 active:bg-zinc-200",
  ],
  ghost: ["", "hover:bg-current/8 active:bg-current/15"],
  destructive: ["bg-red-600 text-white", "hover:bg-red-700 active:bg-red-800"],
  plain: ["", "hover:opacity-80 active:opacity-60"],
};

/** A button's classes; a set background darkens through a filter instead of changing color. */
export function buttonLook(p: Record<string, PropValue>, live: boolean): string {
  const [look, answers] = LOOKS[String(p.variant)] ?? LOOKS.primary!;
  const plain = p.variant === "plain";
  const alone = p.icon && p.text === "";
  // An outline takes its border out of the padding, so buttons beside each other match.
  const padding =
    p.variant === "outline"
      ? alone
        ? "p-[7px]"
        : "px-[15px] py-[7px]"
      : alone
        ? "p-2"
        : "px-4 py-2";
  return cn(
    "self-start",
    plain ? "text-left" : "text-center",
    plain ? "rounded-[6px]" : cn("rounded-[10px] font-medium", padding),
    p.icon && "inline-flex items-center justify-center gap-[0.35em]",
    p.icon && p.iconPosition === "end" && "flex-row-reverse",
    look,
    live &&
      (p.background
        ? "transition-[filter] hover:brightness-90 active:brightness-80"
        : cn(plain ? "transition-opacity" : "transition-colors", answers)),
    Boolean(p.disabled) && "opacity-50",
  );
}
