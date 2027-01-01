import { Checkbox } from "@sprocket/ui/chrome/checkbox";
import { Input } from "@sprocket/ui/chrome/input";
import { PickBox, PickList } from "@sprocket/ui/chrome/pick-list";
import { useState } from "react";

export interface Pickable {
  id: string;
  username: string;
  email: string;
  teaches: boolean;
}

/** People of an organization, to tick. */
export function PickPeople({
  people,
  picked,
  onPick,
}: {
  people: Pickable[];
  picked: string[];
  onPick: (picked: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const search = query.trim().toLowerCase();
  const shown = people.filter(({ username, email }) =>
    `${username} ${email}`.toLowerCase().includes(search),
  );
  const ids = shown.map(({ id }) => id);
  const members = shown.filter((person) => !person.teaches).map(({ id }) => id);
  const all = members.length > 0 && members.every((id) => picked.includes(id));
  if (!people.length) return <p className="text-sm text-muted-fg">Nobody else is here yet</p>;
  return (
    <div className="grid gap-2">
      <Input
        type="search"
        aria-label="Search people"
        placeholder="Search"
        className="h-8 text-sm"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <PickList
        className="max-h-72 overflow-y-auto rounded-md border"
        order={ids}
        value={ids.filter((id) => picked.includes(id))}
        onValueChange={(value) => onPick([...picked.filter((id) => !ids.includes(id)), ...value])}
      >
        {members.length > 0 && (
          <label className="flex items-center gap-3 border-b px-3 py-2 text-sm text-muted-fg">
            <Checkbox
              checked={all}
              onCheckedChange={(on) =>
                onPick(
                  on
                    ? [...new Set([...picked, ...members])]
                    : picked.filter((id) => !members.includes(id)),
                )
              }
            />
            All members
          </label>
        )}
        {shown.map(({ id, username, email }) => (
          <label key={id} className="flex items-center gap-3 px-3 py-1.5 text-sm select-none">
            <PickBox value={id} />
            <span className="min-w-0 flex-1 truncate">{email}</span>
            <span className="truncate text-muted-fg">{username}</span>
          </label>
        ))}
        {!shown.length && <p className="px-3 py-2 text-sm text-muted-fg">No matches</p>}
      </PickList>
    </div>
  );
}
