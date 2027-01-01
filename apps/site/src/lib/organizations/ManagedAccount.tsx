import { Alert, AlertDescription, AlertTitle } from "@sprocket/ui/chrome/alert";
import { Button } from "@sprocket/ui/chrome/button";
import { FieldError } from "@sprocket/ui/chrome/field";
import { useState } from "react";
import { Section } from "#lib/account/Section.tsx";
import { LocalDate } from "#lib/account/sections/LocalDate.tsx";
import type { ManagedView } from "#lib/server/managedView.ts";
import { useChange } from "#lib/teams/useChange.ts";
import { changeKeep, changeOrg } from "./actions.ts";
import { AgeForm, FinishForm, OwnEmail } from "./KeepAccount.tsx";
import { KeepSteps } from "./KeepSteps.tsx";
import { GRACE_DAYS } from "./managed.ts";
import { MadeNotice } from "./MadeNotice.tsx";
import { AskParent } from "./AskParent.tsx";

/** Who manages the account, until when, and how it becomes someone's own (ADR 0109). */
export function ManagedAccount({ view }: { view: ManagedView }) {
  if (view.kind === "left")
    return (
      <Section title="Courses from your organization">
        <p className="rounded-xl bg-card p-4 text-sm">
          You keep the extra courses you had through {view.organization} until{" "}
          <LocalDate date={view.coursesUntil} />. Lessons you finished stay finished.
        </p>
      </Section>
    );
  if (view.kind === "own") return <OwnAccount view={view} />;
  return <MadeAccount view={view} />;
}

function OwnAccount({ view }: { view: Extract<ManagedView, { kind: "own" }> }) {
  const { change, busy, problem } = useChange();
  const { organization, organizationId, endsAt } = view;
  return (
    <Section id="managed" title={`Member of ${organization}`}>
      <div className="grid gap-3 rounded-xl bg-card p-4 text-sm">
        <p>
          This account is yours. While you're a member, {organization} can see your name or
          username, your email, and when you're online, and can put you in its teams. It can't open
          your own projects, or see your lesson progress, settings, or password.
          {endsAt && (
            <>
              {" "}
              Your time there ends on <LastDay endsAt={endsAt} />, and then it's yours alone again.
            </>
          )}
        </p>
        <FieldError className="text-sm">{problem}</FieldError>
        <div>
          <Button
            variant="outline"
            size="lg"
            disabled={busy}
            confirm={{
              title: `Leave ${organization}?`,
              description: `Your account is yours alone again, with your projects and lesson progress. You leave the organization's teams, and what you made there stays in them. You keep the extra courses for ${GRACE_DAYS} days. This signs you out everywhere.`,
              action: "Leave",
            }}
            onClick={() =>
              void change(async () => {
                await changeOrg({ data: { organizationId, do: "leave" } });
                location.assign("/signin?next=/dashboard/account");
              })
            }
          >
            Leave Organization…
          </Button>
        </div>
      </div>
    </Section>
  );
}

/** The end is the start of the next day. */
const LastDay = ({ endsAt }: { endsAt: string }) => (
  <>
    {new Date(new Date(endsAt).getTime() - 1).toLocaleDateString("en-US", {
      dateStyle: "long",
      timeZone: "UTC",
    })}
  </>
);

function MadeAccount({ view }: { view: Extract<ManagedView, { kind: "made" }> }) {
  const { organization, deletedAt, endsAt, step } = view;
  const leaving = view.leftAt !== null;
  const [preparing, setPreparing] = useState(false);
  const early = !leaving && !endsAt && !preparing && (step === "age" || step === "email");
  return (
    <Section id="managed" title={leaving ? "Keep this account" : `Managed by ${organization}`}>
      {deletedAt && (
        <Alert className="p-4 text-sm">
          <AlertTitle>
            This account will be deleted on <LocalDate date={deletedAt} />
          </AlertTitle>
          <AlertDescription className="text-sm">
            Your time in {organization} ended.{" "}
            {step === "off" || step === "refused"
              ? "Download your data before then."
              : "Make it a personal account to keep your projects, lesson progress, and settings."}
          </AlertDescription>
        </Alert>
      )}
      <div className="grid gap-4 rounded-xl bg-card p-4 text-sm">
        {!leaving && <MadeNotice organization={organization} />}
        {!leaving && (
          <p>
            {endsAt ? (
              <>
                Your time there ends on <LastDay endsAt={endsAt} />.
              </>
            ) : (
              "An admin decides when your time there ends."
            )}{" "}
            {view.rule === "off" && !view.approved
              ? `The account is deleted ${GRACE_DAYS} days later, and it can't become a personal one. Download your data before then.`
              : `After that, you have ${GRACE_DAYS} days to make it a personal account with everything in it. Otherwise it's deleted.`}
          </p>
        )}
        {early ? (
          <div>
            <Button variant="outline" size="lg" onClick={() => setPreparing(true)}>
              Get Ready to Keep It
            </Button>
          </div>
        ) : (
          <>
            <KeepSteps view={view} />
            <NextStep view={view} />
          </>
        )}
      </div>
    </Section>
  );
}

function NextStep({ view }: { view: Extract<ManagedView, { kind: "made" }> }) {
  const { organization, step } = view;
  switch (step) {
    case "off":
      return view.leftAt ? (
        <p>{organization} doesn't let these accounts become personal ones.</p>
      ) : null;
    case "ask":
    case "refused":
      return <Ask organization={organization} refused={step === "refused"} />;
    case "waiting":
      return (
        <p>You asked {organization} to let you keep the account. Someone there has to answer.</p>
      );
    case "age":
      return <AgeForm />;
    case "parent":
      return (
        <AskParent asked={view.parentAsked} open={view.childrenOpen} organization={organization} />
      );
    case "email":
      return <OwnEmail />;
    case "time":
      return view.personalEmail ? (
        <div className="grid gap-3">
          <p>
            {view.personalEmail} is ready for when your time there ends. {organization} doesn't see
            it.
          </p>
          <OwnEmail again />
        </div>
      ) : null;
    case "ready":
      return <FinishForm email={view.personalEmail!} passkeys={view.passkeys} />;
  }
}

function Ask({ organization, refused }: { organization: string; refused: boolean }) {
  const { change, busy, problem } = useChange();
  const [asked, setAsked] = useState(false);
  return (
    <div className="grid gap-3">
      <p>
        {refused
          ? `${organization} said no. You can ask again.`
          : `${organization} has to agree before this can be a personal account.`}
      </p>
      <FieldError className="text-sm">{problem}</FieldError>
      <div>
        <Button
          size="lg"
          disabled={busy || asked}
          onClick={() => void change(() => changeKeep({ data: { do: "ask" } })).then(setAsked)}
        >
          Ask to Keep It
        </Button>
      </div>
    </div>
  );
}
