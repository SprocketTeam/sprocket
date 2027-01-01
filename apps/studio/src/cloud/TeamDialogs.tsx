import { RiCloudLine, RiErrorWarningLine, RiLoader4Line, RiTeamLine } from "@remixicon/react";
import type { SaveProblem } from "@sprocket/course";
import { useEffect, useState } from "react";
import { Alert, AlertDescription } from "@sprocket/ui/chrome/alert";
import { Button } from "@sprocket/ui/chrome/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogLoading,
  DialogTitle,
} from "@sprocket/ui/chrome/dialog";
import { Field, FieldContent, FieldLabel } from "@sprocket/ui/chrome/field";
import { RadioGroup, RadioGroupItem } from "@sprocket/ui/chrome/radio-group";
import { accountSite, openSignIn, useAccount } from "../account/client.ts";
import { cloudSave, teamProblemOf, teamSaveRequest } from "./saveState.ts";
import { useTeamLink } from "./teamLink.ts";
import { findEntry } from "../project/files.ts";
import { useStudio } from "../project/store.ts";
import { useKept } from "../ui/useKept.ts";
import { placeRequest } from "./commands.ts";
import { openProject } from "../editor/projects/actions.ts";
import {
  loadTeams,
  moveCloudProject,
  teamList,
  type CloudProject,
} from "../editor/projects/projectBrowser.ts";
import {
  loadNewer,
  openCloudEntry,
  saveAgain,
  saveAsCopy,
  saveOpenTo,
  watchTeamProject,
} from "./teamSave.ts";

export function TeamDialogs() {
  useEffect(() => watchTeamProject(), []);
  return (
    <>
      <TeamSaveDialog />
      <PlaceDialog />
    </>
  );
}

const errorOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

function Problem({ text }: { text: string }) {
  return (
    <Alert variant="destructive">
      <RiErrorWarningLine />
      <AlertDescription className="wrap-anywhere">{text}</AlertDescription>
    </Alert>
  );
}

/** Runs one thing at a time, and closes the dialog when it worked. */
function useWork(close: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const work = async (run: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await run();
      close();
    } catch (problem) {
      setError(errorOf(problem));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, work };
}

const TEAM_SAVE: Record<
  SaveProblem,
  { title: (name: string) => string; text: (team: string) => string }
> = {
  changed: {
    title: (name) => `Someone else saved ${name}`,
    text: (team) =>
      `Your version isn't in ${team}, and it's safe on this device. Save it as a copy to keep both, or load the newer version. Yours stays in the Timeline.`,
  },
  gone: {
    title: (name) => `${name} isn't in the team anymore`,
    text: (team) =>
      `Someone deleted it or moved it out of ${team}. Your version is safe on this device.`,
  },
  left: {
    title: (name) => `${name} can't be saved to the team`,
    text: (team) => `You aren't in ${team} anymore. Your version is safe on this device.`,
  },
};

function TeamSaveDialog() {
  const asked = teamSaveRequest.useValue();
  const workspace = useStudio((s) => s.workspace);
  const name = useStudio((s) => s.project.name);
  const team = useTeamLink(workspace)?.name || "the team";
  const problem = teamProblemOf(cloudSave.useValue(), workspace);
  // The notification can be about a project that they left since.
  useEffect(() => {
    if (asked && asked !== workspace && findEntry(asked))
      openProject(asked, () => teamSaveRequest.set(asked));
  }, [asked, workspace]);
  const open = asked === workspace && !!problem;
  const kind = useKept(open ? problem : undefined);
  const close = () => teamSaveRequest.set(null);
  const { busy, error, work } = useWork(close);
  if (!kind) return null;
  const { title, text } = TEAM_SAVE[kind];
  return (
    <Dialog open={open} onOpenChange={(next) => !next && !busy && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title(name)}</DialogTitle>
          <DialogDescription>{text(team)}</DialogDescription>
        </DialogHeader>
        {error && <Problem text={error} />}
        <DialogFooter>
          <Button variant="outline" className="sm:mr-auto" disabled={busy} onClick={close}>
            Cancel
          </Button>
          {kind === "changed" ? (
            <>
              <Button variant="outline" disabled={busy} onClick={() => void work(loadNewer)}>
                Load Newer Version
              </Button>
              <Button disabled={busy} onClick={() => void work(saveAsCopy)}>
                Save a Copy
              </Button>
            </>
          ) : (
            <Button disabled={busy} onClick={() => void work(() => saveAgain(kind))}>
              {kind === "gone" ? "Save to the Team Again" : "Save to My Projects"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PlaceDialog() {
  const asked = placeRequest.useValue();
  const shown = useKept(asked);
  return (
    <Dialog open={!!asked} onOpenChange={(open) => !open && placeRequest.set(null)}>
      <DialogContent>{shown && <Places asked={shown} />}</DialogContent>
    </Dialog>
  );
}

/** For the person's own projects, next to the teams' IDs. */
const OWN = "own";

function Places({ asked }: { asked: CloudProject | "open" }) {
  const openName = useStudio((s) => s.project.name);
  const user = useAccount()?.user;
  const { teams, failed } = teamList.useValue();
  const [loaded, setLoaded] = useState(false);
  const [cloud] = useState(() => (asked === "open" ? openCloudEntry() : asked));
  const now = cloud ? (cloud.team?.id ?? OWN) : null;
  const [picked, setPicked] = useState<string | null>(now);
  const close = () => placeRequest.set(null);
  const { busy, error, work } = useWork(close);
  const id = user?.id;
  useEffect(() => {
    if (!id) return;
    let live = true;
    void loadTeams().then(() => live && setLoaded(true));
    return () => {
      live = false;
    };
  }, [id]);
  const save = () => {
    const team = teams.find((t) => t.id === picked) ?? null;
    return asked === "open" ? saveOpenTo(team) : moveCloudProject(asked, team);
  };
  const name = asked === "open" ? openName : asked.name;
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {now ? "Move" : "Save"} “{name}”
        </DialogTitle>
        <DialogDescription>
          {user
            ? "Everyone in a team can open and change its projects. They use the owner's storage."
            : "Sign in to save a project to a team."}
        </DialogDescription>
      </DialogHeader>
      {(error || failed) && <Problem text={error || failed!} />}
      {user &&
        (loaded || teams.length ? (
          <RadioGroup
            aria-label="Where to save it"
            value={picked}
            onValueChange={(value) => setPicked(value as string)}
          >
            {[{ id: OWN, name: "My Projects" }, ...teams].map((place) => (
              <FieldLabel key={place.id} htmlFor={`place-${place.id}`}>
                <Field orientation="horizontal">
                  {place.id === OWN ? (
                    <RiCloudLine className="size-4 text-muted-fg" />
                  ) : (
                    <RiTeamLine className="size-4 text-muted-fg" />
                  )}
                  <FieldContent className="truncate">{place.name}</FieldContent>
                  <RadioGroupItem id={`place-${place.id}`} value={place.id} disabled={busy} />
                </Field>
              </FieldLabel>
            ))}
          </RadioGroup>
        ) : (
          <DialogLoading />
        ))}
      <DialogFooter>
        {user && (
          <Button
            variant="ghost"
            className="sm:mr-auto"
            render={<a href={`${accountSite()}/dashboard/teams`} target="_blank" rel="noopener" />}
          >
            Manage Teams
          </Button>
        )}
        <Button variant="outline" disabled={busy} onClick={close}>
          Cancel
        </Button>
        {user ? (
          <Button
            disabled={busy || !picked}
            disabledWhy={now && picked === now ? "It's already there." : undefined}
            onClick={() => void work(save)}
          >
            {busy && <RiLoader4Line data-icon="inline-start" className="animate-spin" />}
            {now ? "Move" : "Save"}
          </Button>
        ) : (
          <Button onClick={() => openSignIn()}>Sign In</Button>
        )}
      </DialogFooter>
    </>
  );
}
