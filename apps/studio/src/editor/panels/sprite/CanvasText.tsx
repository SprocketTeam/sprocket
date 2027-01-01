import type { CSSProperties } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { Input } from "@sprocket/ui/chrome/input";
import { Kbd } from "@sprocket/ui/chrome/kbd";
import { ToolbarButton } from "@sprocket/ui/chrome/toolbar";
import { px } from "@sprocket/ui/lib/canvas-view";
import { focusSoon } from "./textPixels.ts";

/** Text typed right on the picture. Its box is as wide as the text at every zoom. */
export function CanvasText({
  x,
  y,
  width,
  value,
  onChange,
  onConfirm,
  onCancel,
  className,
  style,
}: {
  x: number;
  y: number;
  width: number;
  value: string;
  onChange: (text: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
  className?: string;
  style: CSSProperties;
}) {
  return (
    <Input
      ref={focusSoon}
      aria-label="Text"
      className={cn(
        "absolute h-auto rounded-none border-0 bg-transparent p-0 outline-1 outline-info outline-dashed focus-visible:ring-0 not-focus-within:hover-self:bg-transparent dark:bg-transparent",
        className,
      )}
      style={{
        left: px(x),
        top: px(y),
        // Two more pixels, so the caret at the end shows and nothing scrolls.
        width: `calc(${px(width)} + 2px)`,
        ...style,
      }}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onConfirm}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") onConfirm();
        else if (e.key === "Escape") onCancel();
      }}
    />
  );
}

/** What Escape and Enter do while text is typed. */
export function TypingKeys({ onCancel }: { onCancel: () => void }) {
  return (
    <>
      <ToolbarButton
        size="sm"
        variant="ghost"
        className="text-muted-fg"
        // Keeps the text box focused, because leaving it confirms the text.
        onPointerDown={(e) => e.preventDefault()}
        onClick={onCancel}
      >
        Cancel <Kbd>Esc</Kbd>
      </ToolbarButton>
      <ToolbarButton size="sm" variant="ghost">
        Confirm <Kbd>Enter</Kbd>
      </ToolbarButton>
    </>
  );
}
