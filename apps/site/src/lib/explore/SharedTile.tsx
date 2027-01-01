import { Link } from "@tanstack/react-router";
import { Tile, TILE_NAME_LINK } from "#lib/home/Tile.tsx";
import { PersonName } from "#lib/people/PersonName.tsx";
import { NameCover } from "./NameCover.tsx";
import type { ShownProject } from "./picks.ts";

export function SharedTile({ project }: { project: ShownProject & { summary?: string } }) {
  return (
    <div className="group relative">
      <Tile
        name={
          <Link to="/projects/id/$id" params={{ id: project.id }} className={TILE_NAME_LINK}>
            {project.name}
          </Link>
        }
        cover={<NameCover id={project.id} name={project.name} />}
      >
        {project.summary && (
          <p className="mt-0.5 text-sm text-pretty wrap-anywhere text-muted-fg">
            {project.summary}
          </p>
        )}
        <Facts project={project} />
      </Tile>
    </div>
  );
}

export function Facts({ project }: { project: ShownProject }) {
  const likes = `${project.likes.toLocaleString("en-US")} ${project.likes === 1 ? "like" : "likes"}`;
  return (
    <p className="mt-1 flex flex-wrap gap-x-3 text-xs wrap-anywhere text-muted-fg">
      <span className={project.profile ? "relative z-10 min-w-0" : "min-w-0"}>
        <PersonName
          username={project.maker}
          badge={project.badge}
          link={!!project.profile}
          className=""
        />
      </span>
      <span>Updated {project.updated}</span>
      <span>{likes}</span>
    </p>
  );
}
