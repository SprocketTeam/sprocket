import { Button } from "@sprocket/ui/chrome/button";
import { evaluateWhen, useContextVersion } from "../../extensions/context.ts";
import { runDevtoolsItem } from "../../extensions/host.ts";
import { useDevtoolsPanels } from "../../extensions/devtools/useDevtoolsPanels.ts";
import { ContributedPanel } from "../../extensions/ExtensionView.tsx";
import { useExtensions } from "../../extensions/installed.ts";
import { Note, Row, Rows, Section } from "../ui.tsx";

/** The panels in Devtools, and the buttons extensions add here (`contributes.devtools`), like Academy's Auto-solve. */
export function ExtensionsTab() {
  useContextVersion();
  const withItems = useExtensions().filter((e) => e.contributes.devtools?.length);
  const tools = useDevtoolsPanels();
  if (!withItems.length && !tools.length)
    return <Note>No extension adds internal tools. They list them in contributes.devtools.</Note>;
  return (
    <div className="grid max-w-5xl gap-5">
      {tools.map(({ tab, extension, panel }) => (
        <Section key={tab} title={`${extension.name}: ${panel.title}`}>
          <div className="max-h-96 overflow-auto rounded-md border">
            <ContributedPanel extension={extension.id} panel={panel.id} />
          </div>
        </Section>
      ))}
      {withItems.map((extension) => (
        <Section key={extension.id} title={extension.name}>
          <Rows>
            {extension.contributes.devtools!.map((item) => {
              const ready = evaluateWhen(extension.id, item.when);
              return (
                <Row key={item.id}>
                  <div className="grid min-w-0 gap-0.5">
                    <span className="truncate">{item.title}</span>
                    {item.detail && (
                      <span className="truncate text-2xs text-muted-fg">{item.detail}</span>
                    )}
                  </div>
                  <Button
                    size="xs"
                    variant="outline"
                    className="ml-auto"
                    disabledWhy={ready ? undefined : (item.disabledWhy ?? `Needs ${item.when}`)}
                    onClick={() => runDevtoolsItem(extension.id, item.id)}
                  >
                    Run
                  </Button>
                </Row>
              );
            })}
          </Rows>
        </Section>
      ))}
    </div>
  );
}
