import { cn } from "@sprocket/ui/lib/utils";

export function Chevron({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden
      className={cn("pointer-events-none size-[1.1rem] flex-none opacity-60", className)}
    >
      <path d="M12 16l-6-6h12z" />
    </svg>
  );
}
