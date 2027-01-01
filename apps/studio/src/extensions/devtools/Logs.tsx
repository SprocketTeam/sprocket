import type { LogItem } from "@sprocket/lang";
import { Button } from "@sprocket/ui/chrome/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@sprocket/ui/chrome/select";
import { useState } from "react";
import { useExtensions } from "../installed.ts";
import { clearLogs, useLogs, type LogLine } from "../logs.ts";
import { PanelLog } from "../PanelLog.tsx";

const ALL = "all";

const LEVEL: Record<LogLine["level"], Pick<LogItem, "detail" | "tone">> = {
  info: {},
  warning: { tone: "warning" },
  error: { tone: "warning", detail: "Error" },
  blocked: { tone: "warning", detail: "Blocked" },
};

/** What extensions did, wrote, and weren't allowed to do. */
export function Logs() {
  const names = new Map(useExtensions().map((e) => [e.id, e.name]));
  const logs = useLogs();
  const [from, setFrom] = useState(ALL);
  const nameOf = (id: string) => (id === ALL ? "All extensions" : (names.get(id) ?? id));
  const ids = [...new Set([...logs.map((l) => l.extension), ...(from === ALL ? [] : [from])])];
  return (
    <PanelLog
      items={logs
        .filter((l) => from === ALL || l.extension === from)
        .map((l) => ({
          time: l.time,
          label: nameOf(l.extension),
          text: l.text,
          ...(l.count > 1 && { count: l.count }),
          ...LEVEL[l.level],
        }))}
    >
      <Select value={from} onValueChange={(id) => id !== null && setFrom(id)}>
        <SelectTrigger size="sm" aria-label="Extension">
          <SelectValue>{nameOf}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {[ALL, ...ids.toSorted((a, b) => nameOf(a).localeCompare(nameOf(b)))].map((id) => (
            <SelectItem key={id} value={id}>
              {nameOf(id)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button size="sm" variant="ghost" className="ml-auto" onClick={clearLogs}>
        Clear
      </Button>
    </PanelLog>
  );
}
