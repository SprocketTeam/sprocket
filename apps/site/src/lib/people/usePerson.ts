import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { errorOf } from "#lib/account/client.ts";
import { forgetCards } from "./card.ts";
import { changePerson, type PersonAction } from "./actions.ts";

/** Follows, blocks, and the rest, then shows the page again with what changed. */
export function usePerson() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  async function change(action: PersonAction, username: string) {
    setBusy(true);
    setProblem(undefined);
    try {
      await changePerson({ data: { action, username } });
      forgetCards();
      await router.invalidate();
    } catch (error) {
      setProblem(errorOf(error, "Couldn't save. Try again."));
    }
    setBusy(false);
  }
  return { change, busy, problem };
}
