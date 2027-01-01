import { FieldError } from "@sprocket/ui/chrome/field";
import { Button } from "@sprocket/ui/chrome/button";
import { Input } from "@sprocket/ui/chrome/input";
import { Textarea } from "@sprocket/ui/chrome/textarea";
import { useRouter } from "@tanstack/react-router";
import { cn } from "@sprocket/ui/lib/utils";
import { useState } from "react";
import { authClient } from "#lib/account/client.ts";
import { Section } from "#lib/account/Section.tsx";
import { MAX_USERNAME, tidyUsername, usernameProblem } from "#lib/account/username.ts";
import { ButtonLink } from "#lib/ui/ButtonLink.tsx";
import { LocalDate } from "#lib/account/sections/LocalDate.tsx";
import { LabeledCheckbox } from "#lib/ui/LabeledCheckbox.tsx";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { COLORS, MAX_BIO, type ProfileColor } from "./profile.ts";
import { ProfilePicture } from "./ProfilePicture.tsx";

interface Form {
  name: string;
  username: string;
  color: ProfileColor;
  bio: string;
  visible: boolean;
  projects: boolean;
  named: boolean;
}

export function ProfileEditor({
  user,
  renames,
  teen,
  profile,
  bioReview = null,
}: {
  user: { name: string; username: string };
  /** How often they can still change their username, and the day they get one back. */
  renames: { left: number; next: string | null };
  teen: boolean;
  /** Null when the account can't have a public one. */
  profile:
    | (Pick<Form, "color" | "bio" | "visible" | "projects" | "named"> & { adult: boolean })
    | null;
  /** The bio that waits for staff, or that they didn't allow. */
  bioReview?: { text: string; refused: boolean } | null;
}) {
  const router = useRouter();
  // Only what they changed, so the rest follows the account: switching to a full one gives it a name.
  const [edits, setEdits] = useState<Partial<Form>>({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string>();
  const waiting = bioReview && !bioReview.refused ? bioReview.text : undefined;
  const bio = waiting ?? profile?.bio ?? "";
  const form: Form = {
    name: user.name,
    username: user.username,
    color: profile?.color ?? "gray",
    bio,
    visible: profile?.visible ?? false,
    projects: profile?.projects ?? false,
    named: profile?.named ?? false,
    ...edits,
  };
  const edit = (change: Partial<Form>) => setEdits((before) => ({ ...before, ...change }));

  const newName = !teen && form.name.trim() !== user.name;
  const newUsername = tidyUsername(form.username) !== user.username;
  const newBio = form.bio.trim() !== bio;
  const newProfile =
    !!profile &&
    (form.color !== profile.color ||
      newBio ||
      form.visible !== profile.visible ||
      form.projects !== profile.projects ||
      form.named !== profile.named ||
      // The server looks at a name again before it shows it.
      (newName && form.named));
  const changed = (teen || form.name.trim() !== "") && (newName || newUsername || newProfile);

  async function send(): Promise<string | undefined> {
    if (newName || newUsername) {
      const { error } = await authClient.updateUser({
        ...(newName && { name: form.name.trim() }),
        ...(newUsername && { username: tidyUsername(form.username) }),
      });
      if (error) return error.message ?? "Couldn't save.";
    }
    if (newProfile) {
      const { color, visible, projects, named } = form;
      const response = await fetch("/api/account/profile", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          color,
          shown: visible,
          projects,
          named,
          ...(newBio && { bio: form.bio }),
        }),
      }).catch(() => null);
      if (!response?.ok) {
        const body = (await response?.json().catch(() => null)) as { error?: string } | null;
        return body?.error ?? "Couldn't save.";
      }
    }
  }

  async function save() {
    const wrong = newUsername ? usernameProblem(form.username) : undefined;
    setProblem(wrong);
    if (wrong) return;
    setSaving(true);
    const failed = await send();
    await router.invalidate();
    setSaving(false);
    setProblem(failed);
    if (!failed) setEdits({});
  }

  return (
    <Section
      id="profile"
      title="Profile"
      actions={
        profile && (
          <ButtonLink
            to="/@{$username}"
            params={{ username: user.username }}
            variant="outline"
            size="default"
          >
            View Profile
          </ButtonLink>
        )
      }
    >
      <form
        className="grid gap-4 rounded-xl bg-card p-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (changed) void save();
        }}
      >
        {profile && (
          <div className="flex items-center gap-4">
            <ProfilePicture
              username={user.username}
              color={form.color}
              className="size-14 text-xl"
            />
            <fieldset className="flex flex-wrap gap-2">
              <legend className="mb-1.5 text-sm font-medium">Color</legend>
              {(Object.keys(COLORS) as ProfileColor[]).map((color) => (
                <input
                  key={color}
                  type="radio"
                  name="profile-color"
                  value={color}
                  aria-label={color[0]!.toUpperCase() + color.slice(1)}
                  checked={form.color === color}
                  onChange={() => edit({ color })}
                  className={cn(
                    "size-6 cursor-pointer appearance-none rounded-full ring-offset-2 ring-offset-card outline-none checked:ring-2 checked:ring-fg focus-visible:ring-2 focus-visible:ring-ring",
                    COLORS[color],
                  )}
                />
              ))}
            </fieldset>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {!teen && (
            <LabeledField
              label="Name"
              htmlFor="account-name"
              description={
                form.named
                  ? "Anyone can see it on your profile."
                  : "Only you see it, not your profile."
              }
            >
              <Input
                id="account-name"
                autoComplete="nickname"
                maxLength={80}
                className="h-8 text-sm"
                value={form.name}
                onChange={(event) => edit({ name: event.target.value })}
              />
            </LabeledField>
          )}
          <LabeledField
            label="Username"
            htmlFor="account-username"
            description={<RenameNote {...renames} />}
          >
            <Input
              id="account-username"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={MAX_USERNAME}
              className="h-8 text-sm"
              value={form.username}
              onChange={(event) => edit({ username: event.target.value })}
            />
          </LabeledField>
        </div>
        {profile && !teen && (
          <LabeledField
            label="Bio"
            htmlFor="account-bio"
            description={
              newBio
                ? undefined
                : waiting !== undefined
                  ? "Waiting for review"
                  : bioReview?.refused && "Your last bio wasn't allowed"
            }
          >
            <Textarea
              id="account-bio"
              rows={2}
              maxLength={MAX_BIO}
              className="text-sm"
              value={form.bio}
              onChange={(event) => edit({ bio: event.target.value })}
            />
          </LabeledField>
        )}
        {profile && (
          <LabeledCheckbox
            label="Anyone can see my profile"
            checked={form.visible}
            onChange={(visible) => edit({ visible })}
          />
        )}
        {profile && (
          <LabeledCheckbox
            label="Show my shared projects on my profile"
            checked={form.projects}
            onChange={(projects) => edit({ projects })}
          />
        )}
        {profile?.adult && (
          <LabeledCheckbox
            label="Show my name on my profile"
            checked={form.named}
            onChange={(named) => edit({ named })}
          />
        )}
        <FieldError className="text-sm">{problem}</FieldError>
        <Button
          type="submit"
          size="lg"
          variant="outline"
          className="justify-self-start"
          disabled={saving}
          disabledWhy={!changed ? "Nothing changed" : undefined}
        >
          Save
        </Button>
      </form>
    </Section>
  );
}

function RenameNote({ left, next }: { left: number; next: string | null }) {
  const day = next && <LocalDate date={next} long />;
  if (!left) return <>You can change it again on {day}.</>;
  return (
    <>
      Don't use your real name. You can change it{" "}
      {day ? <>once more until {day}</> : "twice in two weeks"}.
    </>
  );
}
