import type { NotificationKind } from "@sprocket/lang";
import { Button } from "@sprocket/ui/chrome/button";
import { Input } from "@sprocket/ui/chrome/input";
import { Switch } from "@sprocket/ui/chrome/switch";
import { Tabs, TabsList, TabsTrigger } from "@sprocket/ui/chrome/tabs";
import { useState } from "react";
import {
  clearNotifications,
  notify,
  useNotifications,
  type NotifyInput,
} from "../../editor/shell/notifications.ts";
import { setSetting, useSetting } from "../../settings.ts";
import { Note, Row, Rows, Section } from "../ui.tsx";

const KINDS: NotificationKind[] = ["info", "success", "warning", "error"];

const SAMPLES: Record<NotificationKind, Omit<NotifyInput, "kind">> = {
  info: { title: "Project saved", detail: "Saved to this browser." },
  success: { title: "Lesson complete", detail: "Every check passed." },
  warning: { title: "Storage almost full", detail: "Remove old projects to make room." },
  error: { title: "Couldn't open the project", detail: "The file isn't a Sprocket project." },
};

export function NotificationsTab() {
  const [kind, setKind] = useState<NotificationKind>("info");
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [source, setSource] = useState("Devtools");
  const [withAction, setWithAction] = useState(false);
  const popups = useSetting("notifications.popups");
  const count = useNotifications().length;

  const send = (input: NotifyInput) =>
    notify({
      ...input,
      actions: withAction
        ? [{ label: "Undo", run: () => notify({ title: "Undo clicked", source: "Devtools" }) }]
        : undefined,
    });

  return (
    <div className="grid max-w-6xl gap-5 xl:grid-cols-2">
      <Section title="Send">
        <Tabs value={kind} onValueChange={(v) => setKind(v as NotificationKind)}>
          <TabsList variant="segmented" aria-label="Kind">
            {KINDS.map((k) => (
              <TabsTrigger key={k} value={k} className="text-2xs capitalize">
                {k}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={SAMPLES[kind].title}
          aria-label="Title"
          className="h-7 text-xs"
        />
        <Input
          value={detail}
          onChange={(e) => setDetail(e.target.value)}
          placeholder={SAMPLES[kind].detail}
          aria-label="Detail"
          className="h-7 text-xs"
        />
        <Input
          value={source}
          onChange={(e) => setSource(e.target.value)}
          placeholder="Source"
          aria-label="Source"
          className="h-7 text-xs"
        />
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={() =>
              send({
                kind,
                title: title.trim() || SAMPLES[kind].title,
                detail: detail.trim() || SAMPLES[kind].detail,
                source: source.trim() || undefined,
              })
            }
          >
            Send
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              KINDS.forEach((k) => send({ kind: k, ...SAMPLES[k], source: "Devtools" }))
            }
          >
            Send One of Each
          </Button>
        </div>
      </Section>

      <Section
        title="Options"
        actions={
          <Button size="xs" variant="ghost" disabled={!count} onClick={clearNotifications}>
            Clear All ({count})
          </Button>
        }
      >
        <Rows>
          <Row>
            <span>With an action</span>
            <Switch
              size="sm"
              className="ml-auto"
              checked={withAction}
              onCheckedChange={setWithAction}
              aria-label="With an action"
            />
          </Row>
          <Row>
            <span>Pop-ups</span>
            <Switch
              size="sm"
              className="ml-auto"
              checked={popups}
              onCheckedChange={(on) => setSetting("notifications.popups", on)}
              aria-label="Pop-ups"
            />
          </Row>
        </Rows>
        <Note>
          Errors and notifications with an action stay up until dismissed. With pop-ups off, they
          only go to the tray.
        </Note>
      </Section>
    </div>
  );
}
