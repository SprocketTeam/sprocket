import { PasswordInput } from "@sprocket/ui/chrome/password-input";
import { PRODUCT, privacyUrl } from "@sprocket/course";
import { Button } from "@sprocket/ui/chrome/button";
import { Input } from "@sprocket/ui/chrome/input";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Card } from "#lib/account/Card.tsx";
import { callAccount, errorOf } from "#lib/account/client.ts";
import { ChildNotice } from "#lib/children/ChildNotice.tsx";
import { DeleteChild } from "#lib/children/DeleteChild.tsx";
import { pageHead } from "#lib/head.ts";
import { useSite } from "#lib/site.ts";
import { LabeledCheckbox } from "#lib/ui/LabeledCheckbox.tsx";
import { LabeledField } from "#lib/ui/LabeledField.tsx";

// Where a parent answers for a child under 13, and manages the account later (ADR 0079).
export const Route = createFileRoute("/parents")({
  head: () => ({
    meta: [...pageHead("Loading…").meta, { name: "referrer", content: "no-referrer" }],
  }),
  component: Parents,
});

type Link =
  | {
      kind: "request";
      username: string;
      /** It made the account, and the child's time there ended (ADR 0109). */
      organization: string | null;
    }
  | { kind: "account"; username: string; agreedAt: string };

function Parents() {
  const { origin } = useSite();
  // After `#`, so it's never sent as part of an address.
  const [token, setToken] = useState("");
  const [link, setLink] = useState<Link | null>(null);
  const [loading, setLoading] = useState(true);
  const [finished, setFinished] = useState<{ title: string; description: string }>();
  const [isParent, setIsParent] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [saved, setSaved] = useState<string>();

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setProblem(undefined);
    setSaved(undefined);
    try {
      await task();
    } catch (error) {
      setProblem(errorOf(error, "Something went wrong. Try again."));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    async function open() {
      const secret = location.hash.slice(1);
      setToken(secret);
      setLink(null);
      setFinished(undefined);
      setLoading(true);
      if (secret)
        await run(async () => setLink(await callAccount<Link>("/child/parent", { token: secret })));
      setLoading(false);
    }
    const onHashChange = () => void open();
    onHashChange();
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const answer = (allow: boolean, username: string) =>
    run(async () => {
      if (allow && !isParent) throw new Error("Confirm that you're their parent or guardian.");
      await callAccount("/child/answer", { token, allow });
      setFinished(
        allow
          ? {
              title: "Account allowed",
              description: `Your child can sign in as ${username} now. We sent you another email with a link to manage the account.`,
            }
          : {
              title: "Account not allowed",
              description: "We deleted the request and your email address.",
            },
      );
    });

  const changePassword = () =>
    run(async () => {
      await callAccount("/child/parent-password", { token, password });
      setPassword("");
      setSaved("The new password works now, and the account is signed out everywhere.");
    });

  const signOut = () =>
    run(async () => {
      await callAccount("/child/parent-sign-out", { token });
      setSaved("The account is signed out everywhere.");
    });

  async function remove() {
    await callAccount("/child/parent-delete", { token });
    setFinished({
      title: "Account deleted",
      description:
        "We deleted the account, its projects in Sprocket Cloud, its lesson progress, and your email address. Projects saved on a device stay on that device.",
    });
  }

  const sendLinks = () =>
    run(async () => {
      await callAccount("/child/parent-links", { email });
      setFinished({
        title: "Check your email",
        description:
          "If that address manages a child's account, we sent a new link. The old one doesn't work anymore.",
      });
    });

  if (finished) return <Card {...finished} />;
  if (loading) return <Card title="Loading…" />;
  if (link?.kind === "request")
    return (
      <Card title={`Allow “${link.username}”?`} problem={problem}>
        <div className="grid gap-3 text-sm">
          {link.organization ? (
            <p>
              {link.organization} made this {PRODUCT} account, and your child's time there ended.{" "}
              {PRODUCT} is a studio for learning to code by making games and apps. If you allow it,
              it becomes a child's account that you manage, with the projects and lesson progress it
              has. {link.organization} can't see or change it anymore. If you don't, it's deleted.
            </p>
          ) : (
            <p>
              Your child asked for a {PRODUCT} account. {PRODUCT} is a studio for learning to code
              by making games and apps. They can use it without an account. An account keeps their
              projects and lesson progress.
            </p>
          )}
          <ChildNotice />
          <p className="text-muted-fg">
            You can delete the account at any time. If you don't answer in 7 days, we delete the
            request and your email address. Read the{" "}
            <a href={privacyUrl(origin)} className="link">
              Privacy Policy
            </a>
            .
          </p>
        </div>
        {link.organization && (
          <p className="text-sm">
            Only a parent or guardian can allow it. An account that a child allowed with an email of
            their own is suspended.
          </p>
        )}
        <LabeledCheckbox
          label="I'm their parent or guardian"
          checked={isParent}
          onChange={setIsParent}
        />
        <div className="flex justify-between">
          <Button
            variant="outline"
            size="lg"
            disabled={busy}
            onClick={() => void answer(false, link.username)}
          >
            Don't Allow
          </Button>
          <Button size="lg" disabled={busy} onClick={() => void answer(true, link.username)}>
            Allow Account
          </Button>
        </div>
      </Card>
    );
  if (link?.kind === "account")
    return (
      <Card
        title={link.username}
        description={`You allowed this account on ${new Date(link.agreedAt).toLocaleDateString()}.`}
        problem={problem}
      >
        <form
          className="grid gap-3"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void changePassword();
          }}
        >
          <LabeledField label="New password" htmlFor="new-password">
            <PasswordInput
              id="new-password"
              autoComplete="new-password"
              className="h-8 text-sm"
              value={password}
              onValueChange={(value) => setPassword(value)}
            />
          </LabeledField>
          <p className="text-xs text-muted-fg">
            To see or download everything we keep, set a password, sign in with the username, and
            open the Account page.
          </p>
          <p className="text-xs text-muted-fg">
            To see their projects, lessons, and sign-ins, open{" "}
            <Link to="/dashboard/children" className="link">
              Children
            </Link>{" "}
            in a Sprocket account of yours with this same email.
          </p>
          <div>
            <Button type="submit" variant="outline" size="lg" disabled={busy}>
              Set Password
            </Button>
          </div>
        </form>
        {saved && (
          <p className="text-sm text-muted-fg" role="status">
            {saved}
          </p>
        )}
        <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-4">
          <Button variant="outline" size="lg" disabled={busy} onClick={() => void signOut()}>
            Sign Out Everywhere
          </Button>
        </div>
        <DeleteChild key={token} who={{ token }} username={link.username} onDelete={remove} />
      </Card>
    );
  return (
    <Card
      title="Manage a child's account"
      description="Enter the email you allowed the account with, and we'll send you a new link."
      problem={problem}
    >
      <form
        className="grid gap-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void sendLinks();
        }}
      >
        <LabeledField label="Email" htmlFor="parent-email">
          <Input
            id="parent-email"
            type="email"
            autoComplete="email"
            className="h-8 text-sm"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </LabeledField>
        <div className="flex justify-end">
          <Button type="submit" size="lg" disabled={busy}>
            Send Link
          </Button>
        </div>
      </form>
    </Card>
  );
}
