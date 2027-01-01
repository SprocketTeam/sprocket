import { REPORT_REASONS } from "@sprocket/course";
import { Badge } from "@sprocket/ui/chrome/badge";
import { Button } from "@sprocket/ui/chrome/button";
import { Input } from "@sprocket/ui/chrome/input";
import { cn } from "@sprocket/ui/lib/utils";
import type { SubmitEvent } from "react";
import { Details } from "#lib/ui/Details.tsx";
import { OwnerBans } from "./OwnerBans.tsx";
import type { ReportedProject } from "./reported.ts";
import { ResetUsername } from "./ResetUsername.tsx";

const reasonName = (id: string) => REPORT_REASONS.find((r) => r.id === id)?.name ?? id;

interface Props {
  project: ReportedProject;
  mayBan: boolean;
  time: (at: number) => string;
  run: (fields: FormData) => Promise<boolean>;
  onSubmit: (event: SubmitEvent<HTMLFormElement>) => void;
}

/** One reported project: what people said, and what staff can do. */
export function ProjectReports({ project, mayBan, time, run, onSubmit }: Props) {
  const { removed, hidden, ended, views, counts } = project;
  const waiting = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const shown = project.reports.filter((r) => r.open).length;
  const link = "text-sm link";
  return (
    <section className="grid gap-4 rounded-xl border bg-card p-5">
      <div className="grid gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-medium wrap-anywhere">{project.name}</h2>
          <span className="text-sm text-muted-fg">By {project.username}</span>
          {removed !== null && <Badge>Taken down</Badge>}
          {hidden !== null && <Badge variant="destructive">Hidden</Badge>}
          <span className="ml-auto flex gap-3">
            {removed === null && hidden === null && (
              <a className={link} href={project.url}>
                Open
              </a>
            )}
            {project.copy && (
              <a className={link} href={project.copy}>
                Make a Copy
              </a>
            )}
          </span>
        </div>
        <Details className="text-sm text-muted-fg">
          <span>
            {views.toLocaleString("en-US")} {views === 1 ? "view" : "views"}
          </span>
          <span>Weight {project.weight}</span>
          {hidden !== null && <span>Hidden {time(hidden)}</span>}
        </Details>
      </div>
      {removed && <p className="text-sm">Reason given: {removed}</p>}
      {ended && (
        <p className="text-sm">The owner stopped sharing it. Dismissing the reports deletes it.</p>
      )}
      <ul className="grid gap-3 text-sm">
        {project.reports.map((report, i) => (
          <li key={i} className={cn("grid gap-0.5", !report.open && "text-muted-fg")}>
            <span>{reasonName(report.reason)}</span>
            {report.details && (
              <span className="whitespace-pre-wrap wrap-anywhere">{report.details}</span>
            )}
            <Details className="text-xs text-muted-fg">
              <span>{time(report.at)}</span>
              {report.version !== project.version && (
                <span>
                  Version {report.version}, now {project.version}
                  {!report.copy && " (not kept)"}
                </span>
              )}
              {report.repeat && <span>Same visitor again</span>}
              {!report.open && <span>Resolved</span>}
            </Details>
            {report.copy && (
              <a className={cn(link, "justify-self-start")} href={report.copy}>
                Open Version {report.version}
              </a>
            )}
            {mayBan && report.reporter && (
              <details>
                <summary className="w-fit cursor-pointer text-muted-fg">
                  Reported by {report.reporter.username}
                </summary>
                <div className="pt-2">
                  <OwnerBans
                    owner={report.reporter.owner}
                    username={report.reporter.username}
                    time={time}
                    run={run}
                  />
                </div>
              </details>
            )}
          </li>
        ))}
      </ul>
      {waiting > shown && (
        <p className="text-sm text-muted-fg">
          {waiting} reports:{" "}
          {Object.entries(counts)
            .map(([reason, count]) => `${reasonName(reason)} (${count})`)
            .join(", ")}
        </p>
      )}
      <form className="flex flex-wrap gap-2" onSubmit={onSubmit}>
        <input type="hidden" name="id" value={project.id} />
        {removed === null ? (
          <>
            <Input
              name="reason"
              maxLength={1000}
              aria-label="Reason the owner sees"
              placeholder="Reason the owner sees"
              className="h-8 w-auto min-w-48 flex-1 text-sm"
            />
            <Button type="submit" size="lg" name="action" value="remove" variant="destructive">
              Take Down
            </Button>
            <Button type="submit" size="lg" name="action" value="dismiss" variant="outline">
              {hidden !== null && !ended ? "Show Again" : "Dismiss"}
            </Button>
          </>
        ) : (
          <Button type="submit" size="lg" name="action" value="restore" variant="outline">
            Restore
          </Button>
        )}
      </form>
      {project.reports.some((r) => r.open && r.reason === "username") && (
        <ResetUsername username={project.username} onSubmit={onSubmit} />
      )}
      {mayBan && project.owner && (
        <OwnerBans
          key={project.owner.userId}
          owner={project.owner}
          username={project.username}
          time={time}
          run={run}
        />
      )}
    </section>
  );
}
