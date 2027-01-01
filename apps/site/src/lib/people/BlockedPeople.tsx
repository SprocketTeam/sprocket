import { FieldError } from "@sprocket/ui/chrome/field";
import { Button } from "@sprocket/ui/chrome/button";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { errorOf } from "#lib/account/client.ts";
import { Section } from "#lib/account/Section.tsx";
import type { ProfileColor } from "#lib/profile/profile.ts";
import { ProfilePicture } from "#lib/profile/ProfilePicture.tsx";
import { unblock } from "./actions.ts";

export function BlockedPeople({
  people,
}: {
  people: { id: string; username: string | null; color: ProfileColor }[];
}) {
  const router = useRouter();
  const [problem, setProblem] = useState<string>();

  async function remove(id: string) {
    setProblem(undefined);
    try {
      await unblock({ data: { id } });
      await router.invalidate();
    } catch (error) {
      setProblem(errorOf(error, "Couldn't unblock them. Try again."));
    }
  }

  return (
    <Section id="blocked" title="Blocked People">
      <FieldError className="text-sm">{problem}</FieldError>
      <ul className="max-h-96 divide-y overflow-y-auto rounded-xl bg-card">
        {people.map(({ id, username, color }) => (
          <li key={id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
            <ProfilePicture username={username ?? "?"} color={color} className="size-8 text-sm" />
            <span className="min-w-0 flex-1 truncate">{username ?? "Hidden profile"}</span>
            <Button
              variant="ghost"
              aria-label={`Unblock ${username ?? "hidden profile"}`}
              onClick={() => void remove(id)}
            >
              Unblock
            </Button>
          </li>
        ))}
      </ul>
    </Section>
  );
}
