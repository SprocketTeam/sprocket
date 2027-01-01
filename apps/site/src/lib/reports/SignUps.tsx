import { Button } from "@sprocket/ui/chrome/button";

/** Stops new accounts for a while, and lets them in again. */
export function SignUps({
  closed,
  waiting,
  run,
}: {
  closed: boolean;
  waiting: number;
  run: (fields: FormData) => Promise<boolean>;
}) {
  const press = (action: string) => {
    const fields = new FormData();
    fields.set("action", action);
    void run(fields);
  };
  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4 text-sm">
      <div className="grid gap-0.5">
        <h2 className="font-medium">{closed ? "Sign-ups are closed" : "Sign-ups are open"}</h2>
        <p className="text-xs text-muted-fg tabular-nums">{waiting} on the waitlist</p>
      </div>
      {closed ? (
        <Button
          size="lg"
          confirm={{
            title: "Open sign-ups?",
            description:
              "Anyone can create an account again. The waitlist gets emails, up to 25 people now and 25 each day after.",
            action: "Open Sign-Ups",
            destructive: false,
          }}
          onClick={() => press("open-sign-ups")}
        >
          Open Sign-Ups…
        </Button>
      ) : (
        <Button
          size="lg"
          variant="destructive"
          confirm={{
            title: "Close sign-ups?",
            description:
              "Nobody can create an account until you open them again, and sign-up asks for an email to notify instead. Accounts that exist keep working.",
            action: "Close Sign-Ups",
          }}
          onClick={() => press("close-sign-ups")}
        >
          Close Sign-Ups…
        </Button>
      )}
    </section>
  );
}
