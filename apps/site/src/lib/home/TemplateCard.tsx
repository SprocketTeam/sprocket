import { Badge } from "@sprocket/ui/chrome/badge";
import { useSiteLinks } from "#lib/site.ts";
import type { Template } from "./catalog.ts";
import { Cover } from "./Cover.tsx";
import { Tile, TILE_LINK } from "./Tile.tsx";

export function TemplateCard({ template }: { template: Template }) {
  const links = useSiteLinks();
  const tile = (
    <Tile
      name={template.name}
      badge={!template.id && <Badge variant="secondary">Soon</Badge>}
      cover={
        <Cover
          template={template.id}
          art={template.art}
          className={template.id ? undefined : "opacity-45 grayscale-[40%]"}
        />
      }
    >
      <p className="mt-0.5 text-sm text-pretty text-muted-fg">{template.summary}</p>
    </Tile>
  );
  return template.id ? (
    <a href={links.template(template.id)} className={TILE_LINK}>
      {tile}
    </a>
  ) : (
    tile
  );
}
