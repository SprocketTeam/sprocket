import { FieldError } from "@sprocket/ui/chrome/field";
import { Button } from "@sprocket/ui/chrome/button";
import { Alert, AlertDescription, AlertTitle } from "@sprocket/ui/chrome/alert";
import { Link } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { myTeams } from "#lib/teams/actions.ts";
import { authClient, problemOf } from "../client.ts";
import { Section } from "../Section.tsx";

export function DeleteSection({ children }: { children?: ReactNode }) {
  const [problem, setProblem] = useState<string>();
  // Undefined while it loads, and null when it didn't.
  const [teams, setTeams] = useState<{ name: string; people: number }[] | null>();
  useEffect(() => {
    let live = true;
    myTeams().then(
      (found) => live && setTeams(found),
      () => live && setTeams(null),
    );
    return () => {
      live = false;
    };
  }, []);
  const shared = teams?.filter((team) => team.people > 1) ?? [];
  const names = new Intl.ListFormat("en-US").format(shared.map((team) => team.name));

  async function deleteAccount() {
    const { error } = await authClient.deleteUser({ callbackURL: "/" });
    if (!error) return location.assign("/");
    setProblem(problemOf(error, "Couldn't delete your account."));
  }

  return (
    <Section
      id="delete"
      title="Delete account"
      description="Deletes your account, your lesson progress, your projects in Sprocket Cloud, and the teams you own. Projects on your device stay."
    >
      {children}
      {shared.length > 0 && (
        <Alert className="p-4 text-sm">
          <AlertTitle>Other people use your teams</AlertTitle>
          <AlertDescription>
            {names} {shared.length === 1 ? "is" : "are"} deleted with your account, with every
            project in {shared.length === 1 ? "it" : "them"}. To keep a team, open it in{" "}
            <Link to="/dashboard/teams">Teams</Link> and make someone else the owner first.
          </AlertDescription>
        </Alert>
      )}
      <div className="flex items-center gap-3">
        <Button
          size="lg"
          variant="destructive"
          confirm={{
            title: "Delete your account?",
            description:
              teams?.length === 0
                ? "This can't be undone. Your lesson progress and your projects in Sprocket Cloud are deleted, with the trash."
                : "This can't be undone. Your lesson progress and your projects in Sprocket Cloud are deleted, with the trash and the teams you own.",
            action: "Delete Account",
          }}
          onClick={() => void deleteAccount()}
        >
          Delete Account…
        </Button>
        <FieldError className="text-sm">{problem}</FieldError>
      </div>
    </Section>
  );
}
