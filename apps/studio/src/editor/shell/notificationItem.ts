import {
  RiAlertLine,
  RiCheckboxCircleLine,
  RiErrorWarningLine,
  RiInformationLine,
} from "@remixicon/react";
import type { NotificationKind } from "@sprocket/lang";

export const KINDS: Record<NotificationKind, { icon: typeof RiInformationLine; color: string }> = {
  info: { icon: RiInformationLine, color: "text-info" },
  success: { icon: RiCheckboxCircleLine, color: "text-success" },
  warning: { icon: RiAlertLine, color: "text-warning" },
  error: { icon: RiErrorWarningLine, color: "text-destructive" },
};

export const titleClass = "text-xs";
export const detailClass = "text-xs text-muted-fg";
