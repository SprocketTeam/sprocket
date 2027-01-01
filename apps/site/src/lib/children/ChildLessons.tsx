import { RiCheckboxCircleFill, RiCircleLine } from "@remixicon/react";
import { LocalDate } from "#lib/account/sections/LocalDate.tsx";
import { Section } from "#lib/account/Section.tsx";

export function ChildLessons({
  lessons,
}: {
  lessons: {
    id: string;
    title: string;
    unit: string;
    startedAt: string | null;
    doneAt: string | null;
    updatedAt: string;
    /** Only a teen's parent gets these. */
    wrong?: number;
  }[];
}) {
  const done = lessons.filter((lesson) => lesson.doneAt).length;
  return (
    <Section title="Lessons" description={lessons.length ? `${done} finished` : undefined}>
      {lessons.length ? (
        <ul className="divide-y rounded-xl bg-card">
          {lessons.map(({ id, title, unit, startedAt, doneAt, updatedAt, wrong }) => (
            <li key={id} className="flex items-center gap-3 px-4 py-3 text-sm">
              {doneAt ? (
                <RiCheckboxCircleFill className="size-4 shrink-0 text-success" aria-hidden />
              ) : (
                <RiCircleLine className="size-4 shrink-0 text-muted-fg" aria-hidden />
              )}
              <div className="grid min-w-0 flex-1">
                <span className="truncate">{title}</span>
                <span className="truncate text-muted-fg">{unit}</span>
              </div>
              <div className="grid shrink-0 justify-items-end text-muted-fg">
                <span>
                  {doneAt ? "Finished" : startedAt ? "Started" : "Worked on"}{" "}
                  <LocalDate date={doneAt ?? startedAt ?? updatedAt} />
                </span>
                {wrong !== undefined && (
                  <span>
                    {wrong} wrong {wrong === 1 ? "try" : "tries"}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-fg">No lessons started</p>
      )}
    </Section>
  );
}
