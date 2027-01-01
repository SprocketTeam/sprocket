import { describeType, isSprocketType, printType, type Type } from "@sprocket/lang";
import { cn } from "@sprocket/ui/lib/utils";

export function TypeName({
  type,
  ts = false,
  className,
}: {
  type: Type;
  ts?: boolean;
  className?: string;
}) {
  const label =
    ts && !isSprocketType(type)
      ? printType(type)
      : type.kind === "void"
        ? "nothing"
        : describeType(type);
  return (
    <span className={cn("font-mono text-[var(--syntax-type,currentColor)]", className)}>
      {label}
    </span>
  );
}
