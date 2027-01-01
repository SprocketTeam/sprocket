import { DOMAIN } from "@sprocket/course";
import { useEffect, useState } from "react";
import type { SignInData } from "#lib/server/signInLoad.ts";
import { ButtonAnchor, ButtonLink } from "#lib/ui/ButtonLink.tsx";
import { Card } from "./Card.tsx";
import { ChildSignUp } from "./ChildSignUp.tsx";
import { authClient, errorOf, passkeyCanceled, problemOf, type AgeVerdict } from "./client.ts";
import { AgeStep } from "./signin/AgeStep.tsx";
import { CardSteps } from "./signin/CardSteps.tsx";
import { CodeStep } from "./signin/CodeStep.tsx";
import { ConfirmStep } from "./signin/ConfirmStep.tsx";
import { EmailStep } from "./signin/EmailStep.tsx";
import { ageStep, onlyPassword, type Fields, type Flow, type Step } from "./signin/flow.ts";
import { ForgotStep } from "./signin/ForgotStep.tsx";
import { PasswordStep } from "./signin/PasswordStep.tsx";
import { SignUpStep } from "./signin/SignUpStep.tsx";
import { WaitlistStep } from "./signin/WaitlistStep.tsx";

// Better Auth's error codes, for the ones a person can run into.
const RETRY: Record<string, string> = {
  // GitHub also refuses for a few minutes when it gets too many requests from Cloudflare.
  invalid_code: "GitHub didn't finish signing you in. Try again in a few minutes.",
  state_mismatch: "The sign-in took too long or was opened in another tab. Try again.",
  please_restart_the_process: "The sign-in took too long. Try again.",
  access_denied: "Sign-in was canceled.",
  email_not_found: "That account didn't share an email address.",
  unable_to_get_user_info: "Couldn't get your account. Try again.",
  unable_to_create_user: "Couldn't create your account. Try again.",
  SIGN_UPS_FULL: "Sprocket is full right now. Choose Create an account to join the waitlist.",
  SIGN_UPS_CLOSED:
    "New accounts are paused right now. Choose Create an account to hear when they're open again.",
  IDENTITY_BANNED: `That account can't be used on Sprocket. If you think this is a mistake, email support@${DOMAIN}.`,
  personal_account:
    "This email has a personal account, so your organization can't sign you in to it. Sign in with the account's own password, Google, GitHub, or a passkey.",
  wrong_domain: "Your organization can't sign in this email. Ask one of its admins.",
  organization_closed: "Nobody can sign in with this organization right now.",
  signup_disabled: "Couldn't create your account. Try again.",
};

const FOCUS: Partial<Record<Step, string>> = {
  confirm: "button",
  age: "#birth-month",
  tooYoung: "a",
};

/** The fields that can show on the first load, by id. */
const FIRST_FIELDS: Record<string, keyof Fields> = {
  email: "email",
  "birth-year": "year",
  name: "name",
  username: "username",
  "signup-email": "email",
  "new-password": "password",
};

/** What someone typed, or the browser filled in, before the page's code ran. */
function typedEarly(): Partial<Fields> {
  const early = Object.entries(FIRST_FIELDS).flatMap(([id, field]) => {
    const input = document.getElementById(id);
    return input instanceof HTMLInputElement && input.value ? [[field, input.value]] : [];
  });
  return Object.fromEntries(early);
}

export function SignIn({ data, start }: { data: SignInData; start: "email" | "signUp" }) {
  const [step, setStep] = useState<Step>(
    data.confirm
      ? onlyPassword(data.confirm)
        ? "password"
        : "confirm"
      : start === "signUp"
        ? ageStep(data.age, data.childAccounts)
        : "email",
  );
  const [age, setAge] = useState(data.age);
  const [fields, setFields] = useState({
    email: data.confirm?.name ?? "",
    password: "",
    name: "",
    username: "",
    month: "",
    year: "",
    code: "",
    trustDevice: false,
  });
  const [invited, setInvited] = useState(data.invited);
  const [passkeys, setPasskeys] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(
    data.error
      ? (RETRY[data.error] ?? "Something went wrong while signing in. Try again.")
      : undefined,
  );

  const go = (next: Step) => {
    setProblem(undefined);
    setStep(next);
  };

  const flow: Flow = {
    data,
    fields,
    set: (change) => setFields((all) => ({ ...all, ...change })),
    age,
    busy,
    problem,
    go,
    run: async (task) => {
      setBusy(true);
      setProblem(undefined);
      try {
        setProblem((await task()) ?? undefined);
      } catch (error) {
        setProblem(errorOf(error, "Couldn't sign in."));
      } finally {
        setBusy(false);
      }
    },
    // The desktop app picks it up on reload, and anything else goes on with everything loaded again.
    done: () => {
      if (data.desktop) location.reload();
      else location.assign(data.next);
    },
  };

  const passkey = async (autoFill = false) => {
    const { error } = await authClient.signIn.passkey({ autoFill });
    if (!error) flow.done();
    else if (!passkeyCanceled(error))
      return problemOf(error, "Couldn't sign in with that passkey.");
  };

  useEffect(() => flow.set(typedEarly()), []);

  // Offers passkeys in the email field's suggestions, in browsers that can.
  useEffect(() => {
    if (!window.PublicKeyCredential || (data.user && !data.confirm)) return;
    setPasskeys(true);
    if (step !== "email") return;
    void (async () => {
      if (!(await PublicKeyCredential.isConditionalMediationAvailable?.())) return;
      const wrong = await passkey(true);
      if (wrong) setProblem(wrong);
    })();
    // Only once: the browser keeps one request open while the page is.
  }, []);

  if (data.appFailed)
    return (
      <Card
        title="Couldn't open the app"
        description="The app isn't set up right for Sign in with Sprocket. Tell the person who made it."
      >
        <div>
          <ButtonLink variant="outline" to="/">
            Go to Sprocket
          </ButtonLink>
        </div>
      </Card>
    );
  if (data.approved)
    return (
      <Card
        title="Signed in to Sprocket"
        description="You can close this tab and go back to the app."
      />
    );
  if (data.user && data.desktop && !data.confirm)
    return (
      <Card title="Couldn't sign in the app" description="Go back to the app and sign in again." />
    );

  return (
    <CardSteps step={step} focus={FOCUS[step]}>
      <StepCard
        step={step}
        flow={flow}
        invited={invited}
        onInvited={() => setInvited(true)}
        onAge={setAge}
        passkeys={passkeys}
        onPasskey={() => passkey()}
      />
    </CardSteps>
  );
}

function StepCard({
  step,
  flow,
  invited,
  onInvited,
  onAge,
  passkeys,
  onPasskey,
}: {
  step: Step;
  flow: Flow;
  invited: boolean;
  onInvited: () => void;
  onAge: (age: AgeVerdict) => void;
  passkeys: boolean;
  onPasskey: () => Promise<string | void>;
}) {
  const { data, go } = flow;
  switch (step) {
    case "email":
      return <EmailStep flow={flow} passkeys={passkeys} onPasskey={onPasskey} />;
    case "confirm":
      return <ConfirmStep flow={flow} passkeys={passkeys} onPasskey={onPasskey} />;
    case "child":
      return <ChildSignUp onHaveAccount={() => go("email")} />;
    case "password":
      return <PasswordStep flow={flow} />;
    case "forgot":
      return <ForgotStep flow={flow} />;
    case "code":
    case "backupCode":
      return <CodeStep flow={flow} backup={step === "backupCode"} />;
    case "age":
      return (
        <AgeStep
          flow={flow}
          onAge={(verdict) => {
            onAge(verdict);
            go(ageStep(verdict, data.childAccounts));
          }}
        />
      );
    case "signUp":
      return data.waitlist === "closed" || (data.waitlist && !invited) ? (
        <WaitlistStep flow={flow} why={data.waitlist} onInvited={onInvited} />
      ) : (
        <SignUpStep flow={flow} />
      );
    case "tooYoung":
      return (
        <Card
          title="Sorry about that!"
          description="You're too young to create an account right now. You can keep using Sprocket without one; your projects stay on your device."
        >
          <div>
            <ButtonAnchor href={data.next}>OK</ButtonAnchor>
          </div>
        </Card>
      );
  }
}
