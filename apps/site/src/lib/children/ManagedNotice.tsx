import { Section } from "#lib/account/Section.tsx";

/** For the Account page of someone under 13, so they know what their parent can see (ADR 0082). */
export function ManagedNotice() {
  return (
    <Section title="Your parent or guardian">
      <div className="grid gap-2 rounded-xl bg-card p-4 text-sm">
        <p>
          They can see your projects in Sprocket Cloud, your lessons, and where you're signed in.
        </p>
        <p className="text-muted-fg">
          They can also set a new password, sign you out, and delete your account.
        </p>
      </div>
    </Section>
  );
}
