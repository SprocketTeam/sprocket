import { RiCheckLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { FieldError } from "@sprocket/ui/chrome/field";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useSite } from "#lib/site.ts";
import { ButtonLink } from "#lib/ui/ButtonLink.tsx";
import { askForNotice } from "./finished.ts";

/** In place of starting a course, until the courses open. */
export function CoursesSoon({ notice, next }: { notice: boolean | null; next: string }) {
  const { account } = useSite();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  async function ask(on: boolean) {
    setBusy(true);
    setProblem(undefined);
    try {
      await askForNotice({ data: on });
      await router.invalidate();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Couldn't save. Try again.");
    }
    setBusy(false);
  }

  return (
    <section className="flex flex-wrap items-center gap-4 rounded-xl bg-card p-5">
      <div className="grid min-w-0 flex-1 gap-1">
        <h2 className="font-heading font-medium">The courses open soon</h2>
        <p className="text-sm text-muted-fg">
          {notice === null
            ? "We're still working on them."
            : notice
              ? "We'll send you one email when they open."
              : "We can send you one email when they open."}
        </p>
        {problem && <FieldError className="text-sm">{problem}</FieldError>}
      </div>
      {!account ? (
        <ButtonLink to="/signin" search={{ next }}>
          Sign In to Get Notified
        </ButtonLink>
      ) : notice === null ? null : notice ? (
        <Button variant="outline" size="lg" disabled={busy} onClick={() => void ask(false)}>
          <RiCheckLine /> Don't Notify Me
        </Button>
      ) : (
        <Button size="lg" disabled={busy} onClick={() => void ask(true)}>
          Notify Me
        </Button>
      )}
    </section>
  );
}
