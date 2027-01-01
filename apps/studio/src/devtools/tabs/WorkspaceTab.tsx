import { Switch } from "@sprocket/ui/chrome/switch";
import { useExtensions } from "../../extensions/installed.ts";
import { contributionsTo, definedPoints } from "../../extensions/points.ts";
import { useStudio } from "../../project/store.ts";
import { SIDE_VIEWS, type SideView } from "@sprocket/lang";
import {
  setDevFlag,
  setSideViewOverride,
  setViewOverride,
  useDevState,
  type ViewOverrides,
} from "../flags.ts";
import { Code, Note, Row, Rows, Section } from "../ui.tsx";

const VIEWS: { id: Exclude<keyof ViewOverrides, "sideViews">; label: string }[] = [
  { id: "explorer", label: "Explorer" },
  { id: "inspector", label: "Inspector" },
  { id: "output", label: "Console and Problems" },
  { id: "typescript", label: "TypeScript view" },
  { id: "html", label: "HTML toggle" },
  { id: "pageEditing", label: "Page editing" },
  { id: "menubar", label: "Menubar" },
];

const SIDE_VIEW_LABELS: Record<SideView, string> = {
  explorer: "Explorer button",
  search: "Search button",
  scm: "Source Control button",
  extensions: "Extensions button",
};

export function WorkspaceTab() {
  const owner = useStudio((s) => s.owner);
  const workspace = useStudio((s) => s.workspace);
  const running = useExtensions();
  const dev = useDevState();
  const points = definedPoints(running);

  return (
    <div className="grid max-w-6xl gap-5 xl:grid-cols-2">
      <div className="flex flex-col gap-5">
        <Section title="Open workspace">
          <Rows>
            <Row>
              <span>Key</span>
              <Code>{workspace}</Code>
            </Row>
            <Row>
              <span>Owner</span>
              {owner ? (
                <Code>{`${owner.extension} / ${owner.id}`}</Code>
              ) : (
                <span>Your project</span>
              )}
            </Row>
            {owner && (
              <Row>
                <span>Panels</span>
                <Code>{owner.panels.join(", ") || "None"}</Code>
              </Row>
            )}
          </Rows>
        </Section>

        <Section title="Contribution points">
          {points.length === 0 ? (
            <Note>No running extension defines a contribution point.</Note>
          ) : (
            <Rows>
              {points.flatMap(({ point, extension }) =>
                contributionsTo(point.id, running).map((c) => (
                  <Row key={`${point.id}:${c.extension.id}`} className="items-start">
                    <span className="flex min-w-0 flex-col">
                      <span>
                        {point.title} from {c.extension.name}: {c.items.length}
                      </span>
                      {c.problems.map((problem) => (
                        <span key={problem} className="text-destructive">
                          {problem}
                        </span>
                      ))}
                    </span>
                    <Code>{`${extension.id}#${point.id}`}</Code>
                  </Row>
                )),
              )}
            </Rows>
          )}
          <Note>Items that don't match the point's schema are left out and listed here.</Note>
        </Section>
      </div>

      <Section
        title="Workspace views"
        actions={
          <Switch
            size="sm"
            checked={dev.flags.workspaceViews === true}
            onCheckedChange={(on) => setDevFlag("workspaceViews", on)}
            aria-label="Override workspace views"
          />
        }
      >
        <Note>
          Overrides what an extension's workspace shows, to try a lesson with more or fewer panels.
          Panels change on the next layout reset; the TypeScript view and HTML toggle change right
          away.
        </Note>
        <Rows>
          {VIEWS.map((v) => (
            <Row key={v.id}>
              <span>{v.label}</span>
              <Switch
                size="sm"
                className="ml-auto"
                disabledWhy={
                  dev.flags.workspaceViews ? undefined : "Turn on Workspace views first."
                }
                checked={dev.workspaceViews[v.id]}
                onCheckedChange={(on) => setViewOverride(v.id, on)}
                aria-label={v.label}
              />
            </Row>
          ))}
          {SIDE_VIEWS.map((v) => (
            <Row key={v}>
              <span>{SIDE_VIEW_LABELS[v]}</span>
              <Switch
                size="sm"
                className="ml-auto"
                disabledWhy={
                  dev.flags.workspaceViews ? undefined : "Turn on Workspace views first."
                }
                checked={dev.workspaceViews.sideViews.includes(v)}
                onCheckedChange={(on) => setSideViewOverride(v, on)}
                aria-label={SIDE_VIEW_LABELS[v]}
              />
            </Row>
          ))}
        </Rows>
      </Section>
    </div>
  );
}
