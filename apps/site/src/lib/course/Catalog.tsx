import { COURSE_TOPICS, COURSES, type CourseTopic } from "@sprocket/course";
import { useState } from "react";
import { Filters } from "#lib/home/Filters.tsx";
import { PageSection } from "#lib/ui/PageSection.tsx";
import { Continue } from "./Continue.tsx";
import { CoursesSoon } from "./CoursesSoon.tsx";
import { CourseCard } from "./CourseCard.tsx";
import type { Learning } from "./finished.ts";
import { progressIn } from "./progress.ts";

const SHOWN = COURSES.filter((course) => course.status !== "hidden");
const used = new Set(SHOWN.map((course) => course.topic));
const TOPICS: { id: "all" | CourseTopic; name: string }[] = [
  { id: "all", name: "All" },
  ...(Object.entries(COURSE_TOPICS) as [CourseTopic, string][])
    .filter(([id]) => used.has(id))
    .map(([id, name]) => ({ id, name })),
];

/** Every course, with the ones that someone started first. On Academy, and in the dashboard. */
export function Catalog({ learning, path }: { learning: Learning; path: string }) {
  const done = new Set(learning.done);
  const [topic, setTopic] = useState<"all" | CourseTopic>("all");
  const [search, setSearch] = useState("");
  const words = search.trim().toLowerCase();
  const started = SHOWN.filter((course) => {
    const { finished, next } = progressIn(course, done);
    return finished > 0 && next;
  });
  const found = SHOWN.filter(
    (course) =>
      (topic === "all" || course.topic === topic) &&
      [course.title, course.summary, ...course.units.flatMap((u) => [u.title, u.summary])]
        .join(" ")
        .toLowerCase()
        .includes(words),
  );
  return (
    <>
      {!learning.open && <CoursesSoon notice={learning.notice} next={path} />}
      {started.length > 0 && (
        <PageSection title="Keep going">
          <ul className="grid gap-4 lg:grid-cols-2">
            {started.map((course) => (
              <Continue key={course.id} course={course} done={done} />
            ))}
          </ul>
        </PageSection>
      )}
      <div className="grid gap-4">
        <Filters
          options={TOPICS}
          picked={topic}
          onPick={setTopic}
          search={search}
          onSearch={setSearch}
          label="Search courses"
        />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {found.length ? (
            found.map((course) => (
              <CourseCard
                key={course.id}
                course={course}
                done={done}
                badge={
                  done.size === 0 && course.id === "start" ? "New to code? Start here" : undefined
                }
              />
            ))
          ) : (
            <p className="text-sm text-muted-fg">No matches</p>
          )}
        </div>
      </div>
    </>
  );
}
