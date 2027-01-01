import { Link } from "@tanstack/react-router";
import { SortHead, useSort } from "#lib/dashboard/sort.tsx";
import type { ProjectActivity } from "#lib/server/activity.ts";

const COLUMNS = {
  name: { text: (project: ProjectActivity) => project.name },
  views: { number: (project: ProjectActivity) => project.views },
  likes: { number: (project: ProjectActivity) => project.likes },
  allViews: { number: (project: ProjectActivity) => project.allViews },
  allLikes: { number: (project: ProjectActivity) => project.allLikes },
};
type By = keyof typeof COLUMNS;

const NUMBERS: { by: Exclude<By, "name">; label: string; likes: boolean; wide: boolean }[] = [
  { by: "views", label: "Views", likes: false, wide: false },
  { by: "likes", label: "Likes", likes: true, wide: false },
  { by: "allViews", label: "All-time views", likes: false, wide: true },
  { by: "allLikes", label: "All-time likes", likes: true, wide: true },
];

/** Each shared project's own numbers. */
export function ProjectNumbers({
  projects,
  likes,
}: {
  projects: ProjectActivity[];
  /** Whether these can have likes. */
  likes: boolean;
}) {
  const { sort, sortBy, sorted } = useSort<ProjectActivity, By>(COLUMNS, "views");
  const numbers = NUMBERS.filter((column) => likes || !column.likes);
  return (
    <table className="w-full table-fixed border-separate border-spacing-0 overflow-hidden rounded-xl bg-card text-sm">
      <thead className="text-xs text-muted-fg">
        <tr>
          <SortHead by="name" sort={sort} onSort={sortBy} className="pl-4 text-left">
            Project
          </SortHead>
          {numbers.map(({ by, label, wide }) => (
            <SortHead
              key={by}
              by={by}
              sort={sort}
              onSort={sortBy}
              className={`text-right ${wide ? "w-36 max-md:hidden" : "w-20 sm:w-28"} last:pr-4 max-md:pr-3`}
            >
              {label}
            </SortHead>
          ))}
        </tr>
      </thead>
      <tbody>
        {sorted(projects).map((project) => (
          <tr key={project.id} className="motion-hover hover:bg-accent/60 *:border-t">
            <th scope="row" className="p-0 text-left font-medium">
              <Link
                to="/projects/id/$id"
                params={{ id: project.id }}
                className="block truncate rounded-md px-4 py-3 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
              >
                {project.name}
              </Link>
            </th>
            {numbers.map(({ by, wide }) => (
              <td
                key={by}
                className={`pr-4.5 text-right tabular-nums last:pr-8.5 max-md:pr-7.5 ${wide ? "text-muted-fg max-md:hidden" : ""}`}
              >
                {project[by].toLocaleString("en-US")}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
