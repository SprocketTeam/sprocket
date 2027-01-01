import { FieldError } from "@sprocket/ui/chrome/field";
import { Badge } from "@sprocket/ui/chrome/badge";
import { Button } from "@sprocket/ui/chrome/button";
import { Input } from "@sprocket/ui/chrome/input";
import { Textarea } from "@sprocket/ui/chrome/textarea";
import { createFileRoute, useHydrated, useRouter, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Section } from "#lib/account/Section.tsx";
import {
  readSubmission,
  SUBMISSION_LIMITS,
  type SubmissionFields,
} from "#lib/extensions/fields.ts";
import {
  loadSubmissions,
  submit,
  withdraw,
  type OwnSubmission,
} from "#lib/extensions/submissions.ts";
import { pageHead } from "#lib/head.ts";
import { Page } from "#lib/Page.tsx";
import { useSiteLinks } from "#lib/site.ts";
import { LabeledField } from "#lib/ui/LabeledField.tsx";

export const Route = createFileRoute("/_site/extensions/submit")({
  loader: ({ location }) => loadSubmissions({ data: location.href }),
  head: ({ loaderData }) => (loaderData ? pageHead("Submit an extension") : {}),
  component: SubmitExtension,
});

const STATUS: Record<string, string> = {
  waiting: "Waiting for review",
  approved: "Approved",
  refused: "Not approved",
};

const EMPTY: SubmissionFields = { name: "", url: "", repository: "", notes: "" };

function SubmitExtension() {
  const { refused, submissions } = Route.useLoaderData();
  const { docs } = useSiteLinks();
  return (
    <Page
      narrow
      title="Submit an extension"
      description="Sprocket hosts the extensions it approves, and they show as Trusted in Sprocket Studio."
    >
      {refused ? (
        <p className="text-sm">
          {refused === "email" ? (
            <>
              Verify your email on your{" "}
              <Link className="link" to="/dashboard/account">
                Account page
              </Link>{" "}
              to submit an extension.
            </>
          ) : (
            "This account can't submit extensions."
          )}
        </p>
      ) : (
        <SubmissionForm docs={docs} />
      )}
      {submissions.length > 0 && (
        <Section title="Your submissions">
          <ul className="divide-y overflow-hidden rounded-xl bg-card">
            {submissions.map((submission) => (
              <Submission key={submission.id} submission={submission} />
            ))}
          </ul>
        </Section>
      )}
    </Page>
  );
}

function SubmissionForm({ docs }: { docs: string }) {
  const router = useRouter();
  const [fields, setFields] = useState(EMPTY);
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const input = (key: keyof SubmissionFields) => ({
    id: `extension-${key}`,
    value: fields[key],
    onChange: (event: { target: { value: string } }) =>
      setFields((now) => ({ ...now, [key]: event.target.value })),
  });

  async function send() {
    const read = readSubmission(fields);
    if ("problem" in read) return setProblem(read.problem);
    setBusy(true);
    const result = await submit({ data: read.fields }).catch(() => ({
      problem: "Something went wrong. Try again.",
    }));
    setProblem(result.problem);
    if (!result.problem) {
      setFields(EMPTY);
      await router.invalidate();
    }
    setBusy(false);
  }

  return (
    <form
      className="grid gap-4 rounded-xl bg-card p-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <LabeledField label="Name" htmlFor="extension-name">
        <Input {...input("name")} className="h-8 text-sm" maxLength={SUBMISSION_LIMITS.name} />
      </LabeledField>
      <LabeledField
        label="File"
        htmlFor="extension-url"
        description={
          <>
            The address of its .ts or .js file. See{" "}
            <a href={`${docs}/extensions/publishing`}>Publishing</a>.
          </>
        }
      >
        <Input
          {...input("url")}
          className="h-8 text-sm"
          inputMode="url"
          placeholder="https://example.org/extension.ts"
          maxLength={SUBMISSION_LIMITS.url}
        />
      </LabeledField>
      <LabeledField label="Source code" htmlFor="extension-repository">
        <Input
          {...input("repository")}
          className="h-8 text-sm"
          inputMode="url"
          placeholder="https://github.com/you/extension"
          maxLength={SUBMISSION_LIMITS.url}
        />
      </LabeledField>
      <LabeledField
        label="What it does, and why it needs its permissions"
        htmlFor="extension-notes"
      >
        <Textarea
          {...input("notes")}
          className="min-h-28 text-sm"
          maxLength={SUBMISSION_LIMITS.notes}
        />
      </LabeledField>
      <FieldError className="text-sm">{problem}</FieldError>
      <div>
        <Button type="submit" size="lg" disabled={busy}>
          Submit
        </Button>
      </div>
    </form>
  );
}

function Submission({ submission }: { submission: OwnSubmission }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  // The server doesn't know the visitor's time zone.
  const timeZone = useHydrated() ? undefined : "UTC";
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
      <div className="grid min-w-0 flex-1 gap-0.5">
        <span className="font-medium wrap-anywhere">{submission.name}</span>
        {submission.answer && <span className="wrap-anywhere">{submission.answer}</span>}
        <span className="text-xs text-muted-fg">
          {new Date(submission.createdAt).toLocaleDateString("en-US", {
            dateStyle: "medium",
            timeZone,
          })}
        </span>
      </div>
      <Badge variant="outline">{STATUS[submission.status] ?? submission.status}</Badge>
      {submission.status === "waiting" && (
        <Button
          variant="outline"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await withdraw({ data: submission.id }).catch(() => undefined);
            await router.invalidate();
            setBusy(false);
          }}
        >
          Withdraw
        </Button>
      )}
    </li>
  );
}
