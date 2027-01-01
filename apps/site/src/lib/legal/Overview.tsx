import { Link } from "@tanstack/react-router";
import { OVERVIEW, type Reader } from "./overview.ts";

/** What the Community Guidelines come down to, for someone new. */
export function Overview({ reader }: { reader: Reader }) {
  return (
    <div className="grid gap-3 rounded-xl bg-card p-4 text-sm">
      <h2 className="font-medium">When interacting with the community:</h2>
      <ul className="grid list-disc gap-1.5 pl-5">
        {OVERVIEW[reader].map((rule) => (
          <li key={rule}>{rule}</li>
        ))}
      </ul>
      <Link
        to="/guidelines"
        search={{ for: reader }}
        target="_blank"
        className="link justify-self-start text-muted-fg"
      >
        Read the Community Guidelines
      </Link>
    </div>
  );
}
