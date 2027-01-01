import { PasswordInput } from "@sprocket/ui/chrome/password-input";
import { FieldError } from "@sprocket/ui/chrome/field";
import { Badge } from "@sprocket/ui/chrome/badge";
import { Button } from "@sprocket/ui/chrome/button";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { renderSVG } from "uqr";
import { CopyButton } from "#lib/ui/CopyButton.tsx";
import { CodeInput } from "#lib/ui/CodeInput.tsx";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { authClient, errorOf, problemOf } from "../client.ts";
import { BackupCodes } from "./BackupCodes.tsx";

type Task = "turnOn" | "turnOff" | "newCodes";
const ACTIONS: Record<Task, string> = {
  turnOn: "Continue",
  turnOff: "Turn Off",
  newCodes: "Make New Codes",
};

function check<T>({ data, error }: { data: T | null; error: object | null }): T {
  if (error || !data) throw new Error(problemOf(error ?? {}, "Something went wrong. Try again."));
  return data;
}

export function TwoFactor({ enabled, hasPassword }: { enabled: boolean; hasPassword: boolean }) {
  const router = useRouter();
  /** What the password is being asked for. */
  const [task, setTask] = useState<Task | null>(null);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<{ uri: string; codes: string[] } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  const key = setup ? (new URL(setup.uri).searchParams.get("secret") ?? "") : "";

  function close() {
    setTask(null);
    setSetup(null);
    setPassword("");
    setCode("");
    setProblem(undefined);
  }

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setProblem(undefined);
    try {
      await work();
    } catch (error) {
      setProblem(errorOf(error, "Something went wrong. Try again."));
    } finally {
      setBusy(false);
    }
  }

  const submitPassword = () =>
    run(async () => {
      if (task === "turnOn") {
        const made = check(await authClient.twoFactor.enable({ password }));
        if (!("totpURI" in made)) return;
        close();
        setSetup({ uri: made.totpURI, codes: made.backupCodes });
        return;
      }
      if (task === "turnOff") check(await authClient.twoFactor.disable({ password }));
      else
        setCodes(check(await authClient.twoFactor.generateBackupCodes({ password })).backupCodes);
      close();
      await router.invalidate();
    });

  const submitCode = () =>
    run(async () => {
      check(await authClient.twoFactor.verifyTotp({ code }));
      setCodes(setup?.codes ?? null);
      close();
      await router.invalidate();
    });

  return (
    <div className="grid gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="grid gap-0.5">
          <span className="flex items-center gap-2 text-sm font-medium">
            Two-factor authentication
            {enabled && <Badge variant="secondary">On</Badge>}
          </span>
          <span className="text-sm text-muted-fg">
            {hasPassword
              ? "Signing in with your password also asks for a code from an authenticator app."
              : "Add a password to turn this on."}
          </span>
        </div>
        {hasPassword && !task && !setup && !codes && (
          <div className="flex gap-2">
            {enabled ? (
              <>
                <Button variant="outline" onClick={() => setTask("newCodes")}>
                  New Backup Codes
                </Button>
                <Button variant="outline" onClick={() => setTask("turnOff")}>
                  Turn Off
                </Button>
              </>
            ) : (
              <Button variant="outline" onClick={() => setTask("turnOn")}>
                Turn On
              </Button>
            )}
          </div>
        )}
      </div>

      {codes ? (
        <BackupCodes codes={codes} onDone={() => setCodes(null)} />
      ) : setup ? (
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void submitCode();
          }}
        >
          <p className="text-sm">
            Scan this with your authenticator app, then enter the code it shows.
          </p>
          <img
            src={`data:image/svg+xml,${encodeURIComponent(renderSVG(setup.uri))}`}
            alt="QR code for your authenticator app"
            className="size-44 rounded-md"
          />
          <div className="flex flex-wrap items-center gap-1 text-sm">
            <span className="text-muted-fg">Or enter this key:</span>
            <code className="font-mono text-xs break-all">{key}</code>
            <CopyButton text={key} label="Copy key" />
          </div>
          <LabeledField label="Code" htmlFor="authenticator-code">
            <CodeInput id="authenticator-code" autoFocus value={code} onChange={setCode} />
          </LabeledField>
          <div className="flex gap-2">
            <Button
              type="submit"
              disabled={busy}
              disabledWhy={!code.trim() ? "Enter the code first" : undefined}
            >
              Turn On
            </Button>
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        task && (
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void submitPassword();
            }}
          >
            {task === "newCodes" && <p className="text-sm">Your old backup codes stop working.</p>}
            <LabeledField label="Password" htmlFor="two-factor-password" className="max-w-60">
              <PasswordInput
                id="two-factor-password"
                autoComplete="current-password"
                autoFocus
                className="h-8 text-sm"
                value={password}
                onValueChange={(value) => setPassword(value)}
              />
            </LabeledField>
            <div className="flex gap-2">
              <Button
                type="submit"
                variant={task === "turnOff" ? "destructive" : "default"}
                disabled={busy}
                disabledWhy={!password ? "Enter your password first" : undefined}
              >
                {ACTIONS[task]}
              </Button>
              <Button variant="ghost" onClick={close}>
                Cancel
              </Button>
            </div>
          </form>
        )
      )}
      <FieldError className="text-sm">{problem}</FieldError>
    </div>
  );
}
