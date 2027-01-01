import { FieldError } from "@sprocket/ui/chrome/field";
import { Button } from "@sprocket/ui/chrome/button";
import { Input } from "@sprocket/ui/chrome/input";
import { useRouter } from "@tanstack/react-router";
import { useState, useSyncExternalStore } from "react";
import { authClient, passkeyCanceled, problemOf } from "../client.ts";
import { LocalDate } from "../sections/LocalDate.tsx";

const never = () => () => {};

function NameForm({
  from,
  action,
  onSave,
  onCancel,
}: {
  from: string;
  action: string;
  onSave: (name: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(from);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="flex flex-1 items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!name.trim()) return;
        setBusy(true);
        void onSave(name.trim()).finally(() => setBusy(false));
      }}
    >
      <Input
        className="h-8 max-w-60 text-sm"
        aria-label="Passkey name"
        placeholder="Name"
        maxLength={60}
        autoFocus
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <Button
        type="submit"
        disabled={busy}
        disabledWhy={!name.trim() ? "Enter a name first" : undefined}
      >
        {action}
      </Button>
      <Button variant="ghost" onClick={onCancel}>
        Cancel
      </Button>
    </form>
  );
}

export function Passkeys({
  passkeys,
}: {
  passkeys: { id: string; name: string; since: string | null }[];
}) {
  const router = useRouter();
  const supported = useSyncExternalStore(
    never,
    () => !!window.PublicKeyCredential,
    () => true,
  );
  /** A passkey's id, or "new". */
  const [naming, setNaming] = useState<string | null>(null);
  const [problem, setProblem] = useState<string>();

  function start(id: string) {
    setProblem(undefined);
    setNaming(id);
  }

  async function save(id: string, name: string) {
    setProblem(undefined);
    const { error } =
      id === "new"
        ? await authClient.passkey.addPasskey({ name })
        : await authClient.passkey.updatePasskey({ id, name });
    if (error) {
      if (!passkeyCanceled(error)) setProblem(problemOf(error, "Couldn't save the passkey."));
      return;
    }
    setNaming(null);
    await router.invalidate();
  }

  async function remove(id: string) {
    const { error } = await authClient.passkey.deletePasskey({ id });
    setProblem(error ? problemOf(error, "Couldn't remove the passkey.") : undefined);
    if (!error) await router.invalidate();
  }

  return (
    <div className="grid gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="grid gap-0.5">
          <span className="text-sm font-medium">Passkeys</span>
          {!passkeys.length && (
            <span className="text-sm text-muted-fg">
              Sign in with your fingerprint, face, or device PIN.
            </span>
          )}
        </div>
        {naming !== "new" && (
          <Button
            variant="outline"
            disabledWhy={!supported ? "This browser can't use passkeys" : undefined}
            onClick={() => start("new")}
          >
            Add Passkey
          </Button>
        )}
      </div>
      {naming === "new" && (
        <NameForm
          from={`Passkey ${passkeys.length + 1}`}
          action="Continue"
          onSave={(name) => save("new", name)}
          onCancel={() => setNaming(null)}
        />
      )}
      {passkeys.length > 0 && (
        <ul className="grid gap-2">
          {passkeys.map(({ id, name, since }) => (
            <li key={id} className="flex items-center justify-between gap-2">
              {naming === id ? (
                <NameForm
                  from={name}
                  action="Rename"
                  onSave={(next) => save(id, next)}
                  onCancel={() => setNaming(null)}
                />
              ) : (
                <>
                  <div className="grid min-w-0 text-sm">
                    <span className="truncate">{name}</span>
                    {since && (
                      <span className="text-muted-fg">
                        Added <LocalDate date={since} />
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button variant="ghost" onClick={() => start(id)}>
                      Rename
                    </Button>
                    <Button
                      variant="ghost"
                      confirm={{
                        title: `Remove ${name}?`,
                        description:
                          "You can't sign in with it anymore. Your device may still show it until you delete it there too.",
                        action: "Remove Passkey",
                      }}
                      onClick={() => void remove(id)}
                    >
                      Remove
                    </Button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {!supported && <p className="text-sm text-muted-fg">This browser can't use passkeys.</p>}
      <FieldError className="text-sm">{problem}</FieldError>
    </div>
  );
}
