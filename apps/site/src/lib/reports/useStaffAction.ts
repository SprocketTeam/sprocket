import { useHydrated, useRouter } from "@tanstack/react-router";
import { useState, type SubmitEvent } from "react";
import { PageError } from "#lib/pageError.ts";
import { act, type Result } from "./staff.ts";

/** For the pages with reports and accounts: runs one thing, says how it went, and loads the page again. */
export function useStaffAction() {
  const router = useRouter();
  const [result, setResult] = useState<Result>({});
  // The server doesn't know the visitor's time zone.
  const timeZone = useHydrated() ? undefined : "UTC";

  async function run(fields: FormData): Promise<boolean> {
    const answer = await act({ data: fields }).catch((error: unknown) => ({
      problem: error instanceof PageError ? error.message : "Something went wrong",
    }));
    setResult(answer);
    await router.invalidate();
    return !("problem" in answer && answer.problem);
  }

  async function send(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (await run(new FormData(form, event.nativeEvent.submitter))) form.reset();
  }

  return {
    result,
    time: (at: number) => new Date(at).toLocaleString("en-US", { timeZone }),
    run,
    onSubmit: (event: SubmitEvent<HTMLFormElement>) => void send(event),
  };
}
