import { useState, useSyncExternalStore } from "react";
import { stop } from "../editor/scene/runner.ts";
import type { CloudSync } from "./cloudSync.ts";
import { PlayerButton } from "./PlayerButton.tsx";
import { runReady } from "./runReady.ts";

/** In the corner of an exported page with an app ID: who's signed in, or Sign In with Sprocket. */
export function AccountButton({ sync, problem }: { sync: CloudSync; problem?: string }) {
  const username = useSyncExternalStore(sync.signIn.onChange, () => sync.signIn.user?.username);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(problem);

  const act = async (work: () => Promise<void>, failed: string) => {
    setBusy(true);
    setError(undefined);
    await work().catch(() => setError(failed));
    setBusy(false);
  };
  const signIn = () => act(() => sync.signIn.signIn(), "Couldn't sign in. Try again.");
  const signOut = () =>
    act(async () => {
      await sync.signOut(() => stop("discard"));
      setOpen(false);
      await runReady();
    }, "Couldn't sign out. Check your connection.");

  return (
    <div className="dark fixed top-2 right-2 z-50 flex items-center gap-1 rounded-md border bg-background/90 p-1 text-xs text-fg opacity-70 focus-within:opacity-100 hover:opacity-100">
      {error && (
        <span role="alert" className="px-1.5 text-destructive">
          {error}
        </span>
      )}
      {username === undefined ? (
        <PlayerButton disabled={busy} onClick={() => void signIn()}>
          Sign In with Sprocket
        </PlayerButton>
      ) : (
        <>
          <PlayerButton aria-expanded={open} onClick={() => setOpen(!open)}>
            @{username}
          </PlayerButton>
          {open && (
            <PlayerButton disabled={busy} onClick={() => void signOut()}>
              Sign Out
            </PlayerButton>
          )}
        </>
      )}
    </div>
  );
}
