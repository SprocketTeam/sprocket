import { RiBrushLine, RiCodeSSlashLine, RiFilmLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { cn } from "@sprocket/ui/lib/utils";
import {
  findBase,
  nodeClass,
  type NodeClassName,
  type PropSpec,
  type SceneNode,
} from "../../../project/model.ts";
import { store, useStudio } from "../../../project/store.ts";
import { copyOf, spawnedNow } from "../../../project/spawned.ts";
import { takesAssets } from "../../../project/assetDrop.ts";
import { openScript, showPanel } from "../../shell/dock/dock.ts";
import { NodeIcon } from "../../scene/NodeIcon.tsx";
import { DocsIconLink } from "../../../ui/DocsLink.tsx";
import { Section } from "./Section.tsx";
import { nodeDocsPage } from "./nodeDocs.ts";
import { PropList } from "./PropList.tsx";
import { changedCount } from "./filters.ts";
import { openInSpriteEditor, spriteImageOf } from "../preview.ts";

export function ClassSection({
  node,
  type,
  props,
}: {
  node: SceneNode;
  type: NodeClassName;
  props: PropSpec[];
}) {
  const image = useStudio((s) => spriteImageOf(spawnedNow(s, node.id) ?? node));
  return (
    <Section
      title={type}
      icon={<NodeIcon type={type} className="size-3.5" />}
      doc={nodeClass(type).doc}
      hint={changedCount(node, props)}
      action={
        <>
          {type === "Animation" && (
            <Button
              variant="ghost"
              size="icon-xs"
              className="text-muted-fg"
              tooltip="Edit Animation"
              tooltipSide="top"
              onClick={() => {
                store.select(node.id);
                showPanel("animation");
              }}
            >
              <RiFilmLine />
            </Button>
          )}
          {type === "Sprite" && (
            <Button
              variant="ghost"
              size="icon-xs"
              className="text-muted-fg"
              tooltip="Open in Sprite Editor"
              tooltipSide="top"
              disabledWhy={image ? undefined : "This sprite has no image."}
              onClick={() => openInSpriteEditor(node)}
            >
              <RiBrushLine />
            </Button>
          )}
          <BaseScriptButton type={type} />
          <DocsIconLink page={nodeDocsPage(type)} label={`${type} Docs`} />
        </>
      }
      onAssetDrop={
        takesAssets(node, type) && !copyOf(node.id)
          ? (id, ids) => store.dropAsset(node.id, id, type, ids)
          : undefined
      }
    >
      {props.length ? (
        <PropList node={node} props={props} />
      ) : (
        <p className="text-xs text-muted-fg">{type} has no properties.</p>
      )}
    </Section>
  );
}

export function BaseScriptButton({ type }: { type: NodeClassName }) {
  const hasBase = useStudio((s) => !!findBase(s.project, type)?.scripts?.length);
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      className={cn(!hasBase && "text-muted-fg")}
      tooltip={
        hasBase ? `Open the script for every ${type}` : `Add a script that runs on every ${type}`
      }
      tooltipSide="top"
      onClick={() => openScript(store.addBaseScript(type))}
    >
      <RiCodeSSlashLine />
    </Button>
  );
}
