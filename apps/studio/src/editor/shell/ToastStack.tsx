import {
  Toast,
  ToastClose,
  ToastContent,
  ToastDescription,
  ToastRegion,
  ToastTitle,
} from "@sprocket/ui/chrome/toast";
import { cn } from "@sprocket/ui/lib/utils";
import { useMotionReduced } from "../../motion.ts";
import { NotificationItem } from "./NotificationItem.tsx";
import { detailClass, titleClass } from "./notificationItem.ts";
import { toasts, type ToastDetails } from "./notifications.ts";

const MAX_SHOWN = 4;

/** New notifications pop up here and move on to the tray after a few seconds. */
export function ToastStack() {
  const reduceMotion = useMotionReduced();
  return (
    <ToastRegion
      toaster={toasts}
      maxVisible={MAX_SHOWN}
      // F6 runs the scene here.
      shortcut="shift+f6"
      className="right-3 bottom-8 sm:right-3 sm:w-80"
    >
      {({ id, data }) => {
        const { kind = "info", actions, passing } = (data ?? {}) as Partial<ToastDetails>;
        return (
          <Toast
            className={cn(
              "[body[data-toasts-instant]_&]:transition-none [body[data-toasts-instant]_&]:animate-none",
              reduceMotion && "transition-none",
            )}
          >
            <ToastContent className="block p-0">
              <NotificationItem
                kind={kind}
                title={<ToastTitle className={titleClass} />}
                detail={<ToastDescription className={detailClass} />}
                actions={actions}
                onAction={() => toasts.dismiss(id)}
                closeLabel={passing ? "Dismiss" : "Move to notifications"}
                renderClose={(button) => <ToastClose aria-label="Dismiss" render={button} />}
              />
            </ToastContent>
          </Toast>
        );
      }}
    </ToastRegion>
  );
}
