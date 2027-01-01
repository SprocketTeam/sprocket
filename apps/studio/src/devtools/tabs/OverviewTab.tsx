import { plural } from "@sprocket/lang";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@sprocket/ui/chrome/field";
import { Progress, ProgressLabel, ProgressValue } from "@sprocket/ui/chrome/progress";
import { Switch } from "@sprocket/ui/chrome/switch";
import { Badge } from "@sprocket/ui/chrome/badge";
import { Button } from "@sprocket/ui/chrome/button";
import { RiRefreshLine } from "@remixicon/react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { setLoadsForever, useLoadState, useLoadsForever } from "../../loading.ts";
import { allNodes, allScripts } from "../../project/model.ts";
import { useStudio } from "../../project/store.ts";
import { currentSession } from "../../editor/scene/runner.ts";
import { changedSettings } from "../../settings/schema.ts";
import { getSettings, onSettingsChange } from "../../settings.ts";
import { DEV_FLAGS, flagOn, setDevFlag, useDevState, type DevFlag } from "../flags.ts";
import { Row, Rows, Section, Stat } from "../ui.tsx";
import { kb } from "../format.ts";

export function OverviewTab() {
  const project = useStudio((s) => s.project);
  const running = useStudio((s) => s.running);
  const clones = useStudio((s) => s.clones.length);
  const problems = useStudio((s) =>
    Object.values(s.analyses).reduce((n, a) => n + a.checked.diagnostics.length, 0),
  );
  const timeline = useStudio((s) => s.timeline.length);
  const settings = useSyncExternalStore(onSettingsChange, getSettings);
  const screens = project.scenes;
  const scripts = allScripts(project);
  const blocks = scripts.reduce(
    (n, { script }) => n + (JSON.stringify(script.program).match(/"id":/g)?.length ?? 0),
    0,
  );
  const storage = useStorageSize();
  const session = running ? currentSession() : null;

  return (
    <div className="flex max-w-4xl flex-col gap-5">
      <Section title="Loading">
        <LoadingTools />
      </Section>
      <Section title="Project">
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <Stat
            label="Scenes"
            value={screens.length}
            detail={screens.map((s) => s.name).join(", ") || "None"}
          />
          <Stat
            label="Nodes"
            value={screens.reduce((n, s) => n + allNodes(s.root).length, 0)}
            detail={plural(scripts.length, "script")}
          />
          <Stat
            label="Blocks"
            value={blocks}
            detail={problems ? plural(problems, "problem") : "No problems"}
            tone={problems ? "warning" : undefined}
          />
        </div>
      </Section>
      <Section title="Run">
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <Stat
            label="State"
            value={running ? "Playing" : "Editing"}
            tone={running ? "success" : undefined}
          />
          <Stat label="Showing" value={session?.playing?.name ?? "N/A"} />
          <Stat label="Scripts running" value={session ? session.runtimes.length : "N/A"} />
          <Stat label="Clones" value={clones} />
        </div>
      </Section>
      <Section title="This browser">
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <Stat
            label="localStorage"
            value={kb(storage.total)}
            detail={plural(storage.keys, "key")}
          />
          <Stat label="Project data" value={kb(storage.data)} detail="Storage blocks" />
          <Stat label="Timeline" value={plural(timeline, "entry")} />
          <Stat label="Settings changed" value={Object.keys(changedSettings(settings)).length} />
        </div>
      </Section>
      <Section title="Flags">
        <Flags />
      </Section>
    </div>
  );
}

function useStorageSize() {
  const [size, setSize] = useState({ total: 0, keys: 0, data: 0 });
  useEffect(() => {
    const measure = () => {
      let total = 0;
      let data = 0;
      const keys = Object.keys(localStorage);
      for (const key of keys) {
        const bytes = (key.length + (localStorage.getItem(key)?.length ?? 0)) * 2;
        total += bytes;
        if (key.startsWith("sprocket:data:")) data += bytes;
      }
      setSize({ total, keys: keys.length, data });
    };
    measure();
    const timer = setInterval(measure, 2000);
    return () => clearInterval(timer);
  }, []);
  return size;
}

function LoadingTools() {
  const forever = useLoadsForever();
  const { label, done, total, held } = useLoadState();
  return (
    <div className="flex max-w-xl flex-col gap-3">
      <Field orientation="horizontal">
        <FieldContent>
          <FieldLabel htmlFor="sp-devtools-load-forever">Load forever</FieldLabel>
          <FieldDescription>
            The next load finishes its steps, then stays on the loading screen.
          </FieldDescription>
        </FieldContent>
        <Switch id="sp-devtools-load-forever" checked={forever} onCheckedChange={setLoadsForever} />
      </Field>
      <div className="flex items-center gap-3 rounded-md border bg-card px-3 py-2">
        <Progress value={total ? (done / total) * 100 : null} className="flex-1">
          <ProgressLabel className="text-xs text-muted-fg">
            {!total ? "Not loading" : done === total && !held ? "Loaded" : label}
          </ProgressLabel>
          <ProgressValue className="text-xs" />
        </Progress>
        {held ? (
          <Badge variant="secondary">Held</Badge>
        ) : (
          <Button
            variant="outline"
            size="sm"
            disabledWhy={forever ? undefined : "Turn on Load forever first."}
            onClick={() => location.reload()}
          >
            <RiRefreshLine data-icon="inline-start" />
            Reload
          </Button>
        )}
      </div>
    </div>
  );
}

function Flags() {
  const dev = useDevState();
  return (
    <Rows className="max-w-2xl">
      {(Object.keys(DEV_FLAGS) as DevFlag[]).map((flag) => (
        <Row key={flag} className="items-start py-2">
          <span className="flex min-w-0 flex-col">
            <span className="font-medium">{DEV_FLAGS[flag].title}</span>
            <span className="text-muted-fg">{DEV_FLAGS[flag].description}</span>
          </span>
          <Switch
            size="sm"
            className="ml-auto shrink-0"
            checked={flagOn(dev.flags, flag)}
            onCheckedChange={(on) => setDevFlag(flag, on)}
            aria-label={DEV_FLAGS[flag].title}
          />
        </Row>
      ))}
    </Rows>
  );
}
