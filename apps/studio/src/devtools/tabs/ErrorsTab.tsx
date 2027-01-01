import { RiArrowRightUpLine, RiBugLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { Input } from "@sprocket/ui/chrome/input";
import { Switch } from "@sprocket/ui/chrome/switch";
import { useEffect, useState } from "react";
import { crashTargets } from "../crashTargets.ts";
import { ErrorFallback, type Caught } from "../../errors/ErrorFallback.tsx";
import { Note, Row, Rows, Section } from "../ui.tsx";

const SAMPLE: Caught = {
  error: new Error("Devtools preview: nothing actually broke"),
  componentStack: "\n    at Preview (devtools)",
  where: "Devtools",
  time: Date.now(),
};

export function ErrorsTab() {
  const [filter, setFilter] = useState("");
  const targets = crashTargets(filter);
  return (
    <div className="grid max-w-6xl gap-5 xl:grid-cols-2">
      <div className="flex flex-col gap-5">
        <Section title="Crash">
          <Input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter panels"
            className="h-7 text-xs"
          />
          <Rows className="max-h-72 overflow-auto">
            {targets.map((t) => (
              <Row key={t.id} onClick={t.run}>
                <RiBugLine className="size-3.5 shrink-0 text-muted-fg" />
                <span className="truncate">{t.label}</span>
                {t.detail && (
                  <span className="ml-auto shrink-0 text-2xs text-muted-fg">{t.detail}</span>
                )}
              </Row>
            ))}
          </Rows>
          <Button
            size="sm"
            variant="outline"
            className="self-start"
            onClick={() => window.open("/induce", "_blank")}
          >
            Error pages (new tab) <RiArrowRightUpLine data-icon="inline-end" />
          </Button>
        </Section>
        <BrokenStyles />
      </div>
      <Section title="Fallbacks">
        <Note>How a crash looks in a panel and inline (they don't use the app's stylesheet).</Note>
        <div className="relative h-72 overflow-hidden rounded-md border">
          <ErrorFallback scope="panel" caught={SAMPLE} noun="panel" onReload={() => {}} />
        </div>
        <div className="flex h-9 items-center rounded-md border px-2">
          <ErrorFallback scope="inline" caught={SAMPLE} noun="status bar" onReload={() => {}} />
        </div>
      </Section>
    </div>
  );
}

// Turns off every stylesheet but the fallbacks' own, the way a failed CSS download would.
function BrokenStyles() {
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    if (!broken) return;
    const sheets = [
      ...document.querySelectorAll<HTMLLinkElement | HTMLStyleElement>(
        'link[rel="stylesheet"], style',
      ),
    ].filter((el) => !el.closest(".sp-err-root"));
    for (const el of sheets) el.setAttribute("media", "not all");
    const restore = setTimeout(() => setBroken(false), 20_000);
    return () => {
      clearTimeout(restore);
      for (const el of sheets) el.removeAttribute("media");
    };
  }, [broken]);
  return (
    <Section
      title="Missing stylesheet"
      actions={
        <Switch
          size="sm"
          checked={broken}
          onCheckedChange={setBroken}
          aria-label="Disable stylesheets"
        />
      }
    >
      <Note>
        Turns off the app's CSS, devtools included, for 20 seconds, so a crashed panel can be
        checked without it. Crash something above first.
      </Note>
    </Section>
  );
}
