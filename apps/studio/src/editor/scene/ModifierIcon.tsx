import {
  RiShieldCheckLine,
  RiBasketballLine,
  RiChatQuoteLine,
  RiClockwiseLine,
  RiCursorLine,
  RiDragMove2Line,
  RiExpandDiagonalLine,
  RiFocus2Line,
  RiHand,
  RiFontSize,
  RiSquareLine,
  RiMusic2Line,
} from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import type { StyleGroupName, ModifierName } from "../../project/model.ts";

const GROUP_ICONS = {
  Position: RiDragMove2Line,
  Size: RiExpandDiagonalLine,
  Transform: RiClockwiseLine,
  Text: RiFontSize,
  Box: RiSquareLine,
  Cursor: RiCursorLine,
} satisfies Record<StyleGroupName, typeof RiFontSize>;

const ICONS = {
  Tooltip: RiChatQuoteLine,
  Collider: RiFocus2Line,
  Physics: RiBasketballLine,
  Validator: RiShieldCheckLine,
  Draggable: RiHand,
  Audio: RiMusic2Line,
} satisfies Record<ModifierName, typeof RiFontSize>;

export function ModifierIcon({ name, className }: { name: ModifierName; className?: string }) {
  const Icon = ICONS[name];
  return <Icon aria-hidden className={cn("size-3.5 shrink-0", className)} />;
}

export function StyleGroupIcon({ name, className }: { name: StyleGroupName; className?: string }) {
  const Icon = GROUP_ICONS[name];
  return <Icon aria-hidden className={cn("size-3.5 shrink-0", className)} />;
}
