import { RiCloseLine } from "@remixicon/react";
import type { NotificationKind } from "@sprocket/lang";
import { Button } from "@sprocket/ui/chrome/button";
import { cn } from "@sprocket/ui/lib/utils";
import type { ReactElement, ReactNode } from "react";
import { Hint } from "../../ui/Hint.tsx";
import { KINDS, detailClass } from "./notificationItem.ts";
import type { NotificationAction } from "./notifications.ts";

/** The look shared by pop-ups and the tray. */
export function NotificationItem({
  kind,
  title,
  detail,
  meta,
  actions,
  onAction,
  closeLabel,
  onClose,
  renderClose,
  className,
}: {
  kind: NotificationKind;
  title: ReactNode;
  detail?: ReactNode;
  meta?: ReactNode;
  actions?: NotificationAction[];
  onAction?: () => void;
  closeLabel: string;
  onClose?: () => void;
  renderClose?: (button: ReactElement) => ReactElement;
  className?: string;
}) {
  const { icon: Icon, color } = KINDS[kind];
  const close = (
    <Button size="icon-xs" variant="ghost" aria-label="Dismiss" onClick={onClose}>
      <RiCloseLine />
    </Button>
  );
  return (
    <div className={cn("flex items-start gap-2 px-3 py-2", className)}>
      <Icon className={cn("mt-0.5 size-4 shrink-0", color)} />
      <div className="min-w-0 flex-1 select-text">
        {title}
        {detail}
        {meta && <p className={detailClass}>{meta}</p>}
        {actions && actions.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {actions.map((action) => (
              <Button
                key={action.label}
                size="xs"
                variant="outline"
                onClick={() => {
                  onAction?.();
                  action.run();
                }}
              >
                {action.label}
              </Button>
            ))}
          </div>
        )}
      </div>
      <Hint label={closeLabel}>{renderClose ? renderClose(close) : close}</Hint>
    </div>
  );
}
