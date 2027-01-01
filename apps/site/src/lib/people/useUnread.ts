import { useEffect, useState } from "react";
import { checkIn } from "./actions.ts";

/** Under the five minutes that someone counts as online for. */
const EVERY = 4 * 60 * 1000;
/** Coming back to the tab checks again, but not each time someone switches tabs. */
const LEAST = 60 * 1000;

export interface Counted {
  /** Null for an account that has none, which still checks in. */
  notifications?: number | null;
}

/** The count comes with the page, and a visible tab checks it again now and then. */
export function useUnread(account: Counted): number | null {
  const [checked, setChecked] = useState<{ after: object; count: number | null }>();
  useEffect(() => {
    let last = Date.now();
    const check = (least: number) => {
      if (document.visibilityState !== "visible" || Date.now() - last < least) return;
      last = Date.now();
      checkIn().then(
        (count) => setChecked({ after: account, count }),
        () => {},
      );
    };
    const timer = setInterval(() => check(LEAST), EVERY);
    const back = () => check(LEAST);
    document.addEventListener("visibilitychange", back);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [account]);
  // What the page loaded wins again after it loads once more.
  const count = checked?.after === account ? checked.count : account.notifications;
  return count ?? null;
}

export const unreadText = (count: number) => (count > 99 ? "99+" : String(count));
