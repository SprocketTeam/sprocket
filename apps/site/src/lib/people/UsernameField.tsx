import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
  useAsyncOptions,
} from "@sprocket/ui/chrome/autocomplete";
import { Matched } from "@sprocket/ui/chrome/matched";
import { useState } from "react";
import { MAX_USERNAME, MIN_USERNAME, tidyUsername } from "#lib/account/username.ts";
import { ProfilePicture } from "#lib/profile/ProfilePicture.tsx";
import type { FoundUsername } from "#lib/server/usernameSearch.ts";
import { PersonBadge } from "@sprocket/ui/chrome/person-badge";
import { searchUsernames } from "./searchUsernames.ts";
import type { UsernameScope } from "./usernameScope.ts";

const PAUSE = 250;

/** Names an account, and suggests the ones this person may pick. A whole username works without them. */
export function UsernameField({
  id,
  scope,
  value,
  onChange,
  onPick,
}: {
  /** For its label. Without one, it's named "Username". */
  id?: string;
  scope: UsernameScope;
  value: string;
  onChange: (value: string) => void;
  onPick?: (person: FoundUsername) => void;
}) {
  const [open, setOpen] = useState(false);
  const found = useAsyncOptions<FoundUsername>(
    async (text, { signal }) =>
      tidyUsername(text).length < MIN_USERNAME
        ? []
        : searchUsernames({ data: { scope, text }, signal }),
    { debounce: PAUSE, minLength: MIN_USERNAME },
  );
  return (
    <Autocomplete
      filter={false}
      status={found.status}
      value={value}
      onValueChange={(next, { reason }) => {
        onChange(next);
        if (reason === "input-change") return found.setQuery(next);
        const picked = found.items.find(({ username }) => username === next);
        if (picked) onPick?.(picked);
      }}
      // Nothing opens for a username that isn't there, because typing one can still be right.
      open={open && found.items.length > 0}
      onOpenChange={setOpen}
    >
      <AutocompleteInput
        id={id}
        aria-label={id ? undefined : "Username"}
        placeholder={id ? undefined : "Username"}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={MAX_USERNAME + 1}
        className="h-8 text-sm"
      />
      <AutocompleteContent>
        <AutocompleteList>
          {found.items.map(({ username, color, badge }) => (
            <AutocompleteItem key={username} value={username} label={username}>
              <ProfilePicture username={username} color={color} className="size-5 text-xs" />
              <span className="truncate">
                <Matched text={username} query={tidyUsername(value)} mode="startsWith" />
              </span>
              <PersonBadge badge={badge} />
            </AutocompleteItem>
          ))}
        </AutocompleteList>
      </AutocompleteContent>
    </Autocomplete>
  );
}
