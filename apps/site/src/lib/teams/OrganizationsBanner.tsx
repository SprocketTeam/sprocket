import { RiCloseLine } from "@remixicon/react";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@sprocket/ui/chrome/alert";
import { Button } from "@sprocket/ui/chrome/button";
import { Link } from "@tanstack/react-router";
import { useSyncExternalStore } from "react";

const KEY = "sprocket:organizations-banner";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function dismissed() {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    // Storage is off, so it couldn't stay away.
    return true;
  }
}

function dismiss() {
  localStorage.setItem(KEY, "dismissed");
  for (const listener of listeners) listener();
}

/** Tells people with a team what an organization adds, until they close it in this browser. */
export function OrganizationsBanner() {
  // The server doesn't know, so nobody who closed it sees it come and go.
  const hidden = useSyncExternalStore(subscribe, dismissed, () => true);
  if (hidden) return null;
  return (
    <Alert role="region" aria-label="Organizations" className="p-4 pr-14 text-sm">
      <AlertTitle>Need roles, permissions, or single sign-on?</AlertTitle>
      <AlertDescription className="text-sm">
        Try <Link to="/organizations">Organizations</Link>, for a whole school, club, or company.
      </AlertDescription>
      <AlertAction>
        <Button
          size="icon-lg"
          variant="ghost"
          aria-label="Dismiss"
          tooltip="Dismiss"
          onClick={dismiss}
        >
          <RiCloseLine />
        </Button>
      </AlertAction>
    </Alert>
  );
}
