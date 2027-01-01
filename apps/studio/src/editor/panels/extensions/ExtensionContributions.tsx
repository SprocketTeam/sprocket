import {
  CONTRIBUTION_KINDS,
  isTrusted,
  type BlockDefinition,
  type Extension,
  type Permission,
} from "@sprocket/lang";
import { Button } from "@sprocket/ui/chrome/button";
import { CodeBlock } from "@sprocket/ui/chrome/code-block";
import { Kbd } from "@sprocket/ui/chrome/kbd";
import { Empty, EmptyDescription } from "@sprocket/ui/chrome/empty";
import { contributionSummary } from "../../../extensions/contributionSummary.ts";
import { blockLabel } from "../../../extensions/label.ts";
import { useExtensions, useGrants, type CatalogEntry } from "../../../extensions/installed.ts";
import { runExtensionCommand } from "../../../extensions/host.ts";
import {
  colorThemeKey,
  selectColorTheme,
  useColorThemeChoice,
} from "../../../extensions/themes.ts";
import { goToLink } from "../../../extensions/owned.ts";
import { findPoint } from "../../../extensions/points.ts";
import { resolveKeybinding } from "@sprocket/lang";
import { shortcut } from "../../shell/commands.ts";
import { openContributedPanel } from "../../shell/dock/dock.ts";
import { useWorkspaceActions } from "../../shell/workspaceMenu.ts";
import { HighlightedCode } from "../../../ui/HighlightedCode.tsx";

export function ExtensionContributions({ entry }: { entry: CatalogEntry }) {
  const { extension } = entry;
  const { granted } = useGrants(extension.id);
  const theme = useColorThemeChoice();
  const { blocks, commands, panels, themes, statusBar, variables, devtools, workspaces } =
    extension.contributes;
  const running = useExtensions();
  const workspaceActions = useWorkspaceActions();
  const pointKinds = Object.keys(extension.contributes).filter(
    (kind) => !CONTRIBUTION_KINDS.some((known) => known === kind),
  );
  if (!contributionSummary(extension).length)
    return (
      <Empty className="p-3">
        <EmptyDescription>No contributions</EmptyDescription>
      </Empty>
    );
  const section = (
    title: string,
    permission: Permission,
    count: number,
    children: React.ReactNode,
  ) => (
    <section className="grid min-w-0 gap-2">
      <h2 className="flex flex-wrap items-center gap-2 text-sm font-semibold">
        {title}
        <span className="rounded-full bg-muted px-1.5 text-[11px] font-normal text-muted-fg tabular-nums">
          {count}
        </span>
        {!granted.includes(permission) && (
          <span className="text-xs font-normal text-muted-fg">Not allowed</span>
        )}
      </h2>
      {children}
    </section>
  );
  const why = (permission: Permission) =>
    !entry.running
      ? "It isn't running."
      : granted.includes(permission)
        ? undefined
        : "It doesn't have this permission.";
  return (
    <div className="grid max-w-3xl gap-6">
      {blocks?.length
        ? section(
            "Blocks",
            "blocks",
            blocks.length,
            <ul className="grid gap-3">
              {blocks.map((block) => (
                <BlockRow key={block.opcode} extension={extension} block={block} />
              ))}
            </ul>,
          )
        : null}
      {commands?.length
        ? section(
            "Commands",
            "commands",
            commands.length,
            <ul className="grid gap-1 text-sm">
              {commands.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 wrap-break-word">{c.title}</span>
                  {c.keybinding && <Kbd>{shortcut(resolveKeybinding(c.keybinding))}</Kbd>}
                  <Button
                    size="xs"
                    variant="outline"
                    disabledWhy={why("commands")}
                    onClick={() => runExtensionCommand(extension.id, c.id)}
                  >
                    Run
                  </Button>
                </li>
              ))}
            </ul>,
          )
        : null}
      {panels?.length
        ? section(
            "Panels",
            "panels",
            panels.length,
            <ul className="grid gap-1 text-sm">
              {panels.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 wrap-break-word">{p.title}</span>
                  {/* One that only shows at times, like a lesson's, isn't for opening here. */}
                  {isTrusted(extension) && !p.when && (
                    <Button
                      size="xs"
                      variant="outline"
                      disabledWhy={why("panels")}
                      onClick={() => openContributedPanel(extension.id, p.id, p.title)}
                    >
                      Open
                    </Button>
                  )}
                </li>
              ))}
            </ul>,
          )
        : null}
      {workspaces?.length
        ? section(
            "Workspaces",
            "workspaces",
            workspaces.length,
            <ul className="grid gap-1 text-sm">
              {workspaces.map((w) => (
                <li key={w.id} className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 wrap-break-word">{w.title}</span>
                  <Button
                    size="xs"
                    variant="outline"
                    disabledWhy={why("workspaces")}
                    onClick={() => workspaceActions.contributed(extension.id, w.id)}
                  >
                    Open
                  </Button>
                </li>
              ))}
            </ul>,
          )
        : null}
      {themes?.length
        ? section(
            "Themes",
            "themes",
            themes.length,
            <ul className="grid gap-2 text-sm">
              {themes.map((t) => {
                const key = colorThemeKey({ extension: extension.id, theme: t.id });
                const colors = [...Object.values(t.ui ?? {}), ...Object.values(t.blocks ?? {})];
                return (
                  <li key={t.id} className="flex flex-wrap items-center gap-2">
                    <span className="flex">
                      {colors.slice(0, 8).map((color, i) => (
                        <span
                          key={i}
                          className="size-3.5 rounded-full border"
                          style={{ background: color }}
                        />
                      ))}
                    </span>
                    {t.label}
                    <span className="text-xs text-muted-fg">{t.base}</span>
                    <Button
                      size="xs"
                      variant="outline"
                      disabledWhy={why("themes")}
                      onClick={() =>
                        selectColorTheme(
                          theme === key ? null : { extension: extension.id, theme: t.id },
                        )
                      }
                    >
                      {theme === key ? "Stop using" : "Use"}
                    </Button>
                  </li>
                );
              })}
            </ul>,
          )
        : null}
      {pointKinds.map((kind) => {
        const items = (extension.contributes[kind] ?? []) as { id: string; title?: unknown }[];
        const defined = findPoint(kind, running);
        const link = defined?.point.link;
        return items.length
          ? section(
              defined?.point.title ?? kind,
              kind,
              items.length,
              <>
                {!defined && (
                  <p className="text-xs text-muted-fg">None of your extensions use these yet.</p>
                )}
                <ul className="grid gap-1 text-sm">
                  {items.map((item) => (
                    <li key={item.id} className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 wrap-break-word">
                        {typeof item.title === "string" ? item.title : item.id}
                      </span>
                      {defined && link && (
                        <Button
                          size="xs"
                          variant="outline"
                          disabledWhy={why(kind)}
                          onClick={() =>
                            goToLink(
                              defined.extension.id,
                              link
                                .replaceAll("{extension}", extension.id)
                                .replaceAll("{id}", item.id),
                            )
                          }
                        >
                          Open
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </>,
            )
          : null;
      })}
      {statusBar?.length
        ? section(
            "Status bar",
            "statusBar",
            statusBar.length,
            <ul className="grid gap-1 text-sm">
              {statusBar.map((item) => (
                <li key={item.id}>
                  {item.text}
                  {item.tooltip && <span className="text-muted-fg"> - {item.tooltip}</span>}
                </li>
              ))}
            </ul>,
          )
        : null}
      {variables?.length
        ? section(
            "Kinds of variable",
            "variables",
            variables.length,
            <ul className="grid gap-2 text-sm">
              {variables.map((v) => (
                <li key={v.id} className="grid gap-0.5">
                  {v.title}
                  <span className="text-xs text-muted-fg">{v.description}</span>
                </li>
              ))}
            </ul>,
          )
        : null}
      {import.meta.env.DEV && devtools?.length
        ? section(
            "Internal tools",
            "commands",
            devtools.length,
            <ul className="grid gap-2 text-sm">
              {devtools.map((d) => (
                <li key={d.id} className="grid gap-0.5">
                  {d.title}
                  {d.detail && <span className="text-xs text-muted-fg">{d.detail}</span>}
                </li>
              ))}
            </ul>,
          )
        : null}
      {extension.contributionPoints?.length ? (
        <section className="grid min-w-0 gap-2">
          <h2 className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            Lets other extensions add
            <span className="rounded-full bg-muted px-1.5 text-[11px] font-normal text-muted-fg tabular-nums">
              {extension.contributionPoints.length}
            </span>
          </h2>
          <ul className="grid gap-2 text-sm">
            {extension.contributionPoints.map((point) => (
              <li key={point.id} className="grid gap-0.5">
                <span>
                  {point.title} <code className="text-xs text-muted-fg">{point.id}</code>
                </span>
                <span className="text-xs text-muted-fg">{point.detail}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function BlockRow({ extension, block }: { extension: Extension; block: BlockDefinition }) {
  const defaults = Object.fromEntries(
    Object.entries(block.fields ?? {}).map(([name, f]) => [name, f.default]),
  );
  const { print } = block;
  const code = [
    print.setup,
    print.code ?? [print.open, "  …", print.close].filter(Boolean).join("\n"),
  ]
    .filter(Boolean)
    .join("\n");
  return (
    <li className="grid gap-1.5 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className="min-w-0 rounded-md px-2 py-0.5 text-xs font-medium wrap-break-word text-white"
          style={{ background: extension.color ?? "var(--block-extension)" }}
        >
          {blockLabel(extension.id, block.opcode, defaults, block)}
        </span>
        <span className="text-xs text-muted-fg">{block.kind}</span>
      </div>
      <p className="text-sm text-muted-fg">{block.doc}</p>
      <CodeBlock size="sm">
        <HighlightedCode code={code} language="typescript" />
      </CodeBlock>
    </li>
  );
}
