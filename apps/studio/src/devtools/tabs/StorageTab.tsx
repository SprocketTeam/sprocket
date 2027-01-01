import { RiDeleteBinLine, RiFileCopyLine } from "@remixicon/react";
import { wipeLocal } from "@sprocket/devtools/wipe";
import { Button } from "@sprocket/ui/chrome/button";
import { CodeBlock, CodeBlockContent } from "@sprocket/ui/chrome/code-block";
import { Input } from "@sprocket/ui/chrome/input";
import { useEffect, useState } from "react";
import { useStudio } from "../../project/store.ts";
import { HighlightedCode } from "../../ui/HighlightedCode.tsx";
import { freshStart } from "../clearStorage.ts";
import { Code, Note, Row, Rows, Section } from "../ui.tsx";
import { kb } from "../format.ts";

interface Entry {
  key: string;
  bytes: number;
}

function readKeys(): Entry[] {
  return Object.keys(localStorage)
    .map((key) => ({ key, bytes: (key.length + (localStorage.getItem(key)?.length ?? 0)) * 2 }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

// What each prefix holds, so a key is recognizable at a glance.
const GROUPS: [prefix: string, label: string][] = [
  ["sprocket:data:", "Project data (Storage blocks)"],
  ["sprocket:project", "Projects"],
  ["sprocket:recovery:", "Recovery snapshots"],
  ["sprocket:layout:", "Layouts"],
  ["sprocket:settings", "Settings"],
  ["sprocket:keybindings", "Settings"],
  ["sprocket:ext", "Extensions"],
  ["sprocket:dev", "Devtools"],
  ["sprocket:", "Other Sprocket"],
  ["", "Not Sprocket"],
];

const groupOf = (key: string) => GROUPS.find(([prefix]) => key.startsWith(prefix))![1];

export function StorageTab() {
  const [entries, setEntries] = useState(readKeys);
  const [filter, setFilter] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const refresh = () => setEntries(readKeys());
  useEffect(() => {
    const timer = setInterval(refresh, 2000);
    return () => clearInterval(timer);
  }, []);
  const shown = entries.filter((e) => e.key.toLowerCase().includes(filter.trim().toLowerCase()));
  const groups = [...new Set(shown.map((e) => groupOf(e.key)))];
  const remove = (key: string) => {
    localStorage.removeItem(key);
    if (open === key) setOpen(null);
    refresh();
  };

  return (
    <div className="grid max-w-6xl gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-5">
        <FreshStart />
        <LocalServers />
        <ProjectData onChange={refresh} />
        <Section title="localStorage">
          <Input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter keys"
            className="h-7 text-xs"
          />
          {groups.map((group) => (
            <div key={group} className="flex flex-col gap-1">
              <span className="text-2xs text-muted-fg">{group}</span>
              <Rows>
                {shown
                  .filter((e) => groupOf(e.key) === group)
                  .map((e) => (
                    <Row key={e.key} onClick={() => setOpen(e.key)} active={open === e.key}>
                      <Code>{e.key}</Code>
                      <span className="ml-auto shrink-0 text-2xs text-muted-fg">{kb(e.bytes)}</span>
                    </Row>
                  ))}
              </Rows>
            </div>
          ))}
        </Section>
      </div>
      <Section
        title={open ?? "Value"}
        className="xl:sticky xl:top-0 xl:self-start"
        actions={
          open && (
            <>
              <Button
                size="icon-xs"
                variant="ghost"
                tooltip="Copy"
                onClick={() => void navigator.clipboard.writeText(localStorage.getItem(open) ?? "")}
              >
                <RiFileCopyLine />
              </Button>
              <Button size="icon-xs" variant="ghost" tooltip="Delete" onClick={() => remove(open)}>
                <RiDeleteBinLine />
              </Button>
            </>
          )
        }
      >
        {open ? <Value raw={localStorage.getItem(open)} /> : <Note>Pick a key to see it.</Note>}
      </Section>
    </div>
  );
}

function Value({ raw }: { raw: string | null }) {
  if (raw === null) return <Note>Deleted.</Note>;
  let text = raw;
  let json = false;
  try {
    text = JSON.stringify(JSON.parse(raw), null, 2);
    json = true;
  } catch {
    // Not JSON: show it as it is.
  }
  const long = text.length > 20000;
  const shown = long ? `${text.slice(0, 20000)}\n… ${kb(text.length * 2)} in all` : text;
  return (
    <CodeBlock size="sm">
      {json ? (
        <HighlightedCode code={shown} language="json" wrap className="max-h-[60vh]" />
      ) : (
        <CodeBlockContent wrap className="max-h-[60vh]">
          {shown}
        </CodeBlockContent>
      )}
    </CodeBlock>
  );
}

/** Asks in the panel itself: a dialog would look like the studio's own. */
function FreshStart() {
  const [asking, setAsking] = useState(false);
  return (
    <Section title="Fresh Start">
      <p className="text-xs font-medium text-destructive">
        Deletes everything saved locally for {location.host}. This can't be undone.
      </p>
      <Note>
        Projects saved only in this browser, settings, recovery snapshots, and caches are deleted,
        and so is what other sites on this host and port saved. Cloud data and files on your
        computer are kept, and you stay signed in.
      </Note>
      <div className="flex gap-2">
        <Button
          size="xs"
          variant={asking ? "destructive" : "outline"}
          onClick={() => (asking ? void freshStart() : setAsking(true))}
        >
          {asking ? "Delete All Local Data" : "Fresh Start…"}
        </Button>
        {asking && (
          <Button size="xs" variant="ghost" onClick={() => setAsking(false)}>
            Cancel
          </Button>
        )}
      </div>
    </Section>
  );
}

/** What the dev servers keep, not the browser. The server refuses any host but localhost. */
function LocalServers() {
  const [problem, setProblem] = useState<string>();
  const wipe = async (what: "database" | "account") => {
    const failed = await wipeLocal(what);
    setProblem(failed);
    if (!failed) location.reload();
  };
  return (
    <Section title="Local servers">
      <Note>
        Only on this computer. Production isn't changed. The database has local cloud projects and
        lessons: run <Code>vp run lessons:local</Code> after you wipe it.
      </Note>
      <div className="flex flex-wrap gap-2">
        <WipeButton
          label="Wipe Local Database (Miniflare)"
          sure="Delete Local Database"
          onWipe={() => wipe("database")}
        />
        <WipeButton
          label="Wipe My Local Account"
          sure="Delete My Local Account"
          onWipe={() => wipe("account")}
        />
      </div>
      {problem && (
        <p role="alert" className="text-xs text-destructive">
          {problem}
        </p>
      )}
    </Section>
  );
}

function WipeButton({
  label,
  sure,
  onWipe,
}: {
  label: string;
  sure: string;
  onWipe: () => Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="xs"
      variant={asking ? "destructive" : "outline"}
      disabled={busy}
      onBlur={() => setAsking(false)}
      onClick={() => {
        if (!asking) return setAsking(true);
        setAsking(false);
        setBusy(true);
        void onWipe().finally(() => setBusy(false));
      }}
    >
      {busy ? "Deleting…" : asking ? sure : label}
    </Button>
  );
}

function ProjectData({ onChange }: { onChange: () => void }) {
  const workspace = useStudio((s) => s.workspace);
  const prefix = `sprocket:data:${workspace}:`;
  const keys = Object.keys(localStorage).filter((k) => k.startsWith(prefix));
  return (
    <Section
      title="This project's saved data"
      actions={
        keys.length > 0 && (
          <Button
            size="xs"
            variant="ghost"
            onClick={() => {
              for (const key of keys) localStorage.removeItem(key);
              onChange();
            }}
          >
            Clear all
          </Button>
        )
      }
    >
      {keys.length === 0 ? (
        <Note>Nothing saved yet. Storage blocks save here while the app plays.</Note>
      ) : (
        <Rows>
          {keys.map((key) => (
            <Row key={key}>
              <Code>{key.slice(prefix.length)}</Code>
              <span className="ml-2 truncate font-mono text-[11px] text-muted-fg">
                {localStorage.getItem(key)}
              </span>
              <Button
                size="icon-xs"
                variant="ghost"
                className="ml-auto"
                tooltip="Delete"
                onClick={() => {
                  localStorage.removeItem(key);
                  onChange();
                }}
              >
                <RiDeleteBinLine />
              </Button>
            </Row>
          ))}
        </Rows>
      )}
    </Section>
  );
}
