import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { errorOf } from "#lib/account/client.ts";

/** Runs one change at a time, then shows the page again with it. True when it worked. */
export function useChange() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  async function change(run: () => Promise<unknown>, after?: () => Promise<unknown> | void) {
    setBusy(true);
    setProblem(undefined);
    try {
      await run();
      await after?.();
      await router.invalidate();
      return true;
    } catch (error) {
      setProblem(errorOf(error, "Couldn't save. Try again."));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { change, busy, problem, setProblem };
}
