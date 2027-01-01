import type { ReactNode } from "react";

const EFFECTIVE = "January 1, 2027";

export interface LegalSection {
  id: string;
  title: string;
  /** The section in a sentence or two, above the full text. */
  short?: string;
  body: ReactNode;
}

export function Legal({
  title,
  intro,
  summary,
  sections,
  children,
}: {
  title: string;
  intro: ReactNode;
  summary: string[];
  sections: LegalSection[];
  /** Under the introduction. */
  children?: ReactNode;
}) {
  return (
    <div className="mx-auto grid w-full max-w-7xl flex-1 gap-10 px-6 py-12 lg:grid-cols-[12rem_1fr]">
      <nav aria-label="On this page" className="hidden lg:block">
        <ol className="sticky top-22 grid gap-1.5 text-sm">
          {sections.map((section) => (
            <li key={section.id}>
              <a href={`#${section.id}`} className="text-muted-fg hover:text-fg">
                {section.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>
      <main className="flex max-w-2xl min-w-0 flex-col gap-10">
        <header className="flex flex-col gap-3">
          <h1 className="font-heading text-4xl font-semibold tracking-tight">{title}</h1>
          <p className="text-sm text-muted-fg">Effective {EFFECTIVE}</p>
          <div className="flex flex-col gap-3 text-pretty text-muted-fg">{intro}</div>
          {children}
        </header>
        <aside className="rounded-lg bg-card p-5">
          <h2 className="font-heading font-medium">As you read, you'll notice these key points:</h2>
          <ul className="mt-3 grid list-disc gap-2 pl-5 text-sm text-pretty">
            {summary.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </aside>
        {sections.map((section, i) => (
          // The room above keeps a section's title out from under the header.
          <section
            key={section.id}
            id={section.id}
            className="flex scroll-mt-22 flex-col gap-3 max-md:scroll-mt-28"
          >
            <h2 className="font-heading text-xl font-semibold tracking-tight">
              {i + 1}. {section.title}
            </h2>
            {section.short && (
              <p className="rounded-lg bg-card px-4 py-3 text-sm text-pretty">
                <strong>In short:</strong> {section.short}
              </p>
            )}
            <div className="flex flex-col gap-3 leading-relaxed text-pretty [&_a]:link [&_h3]:mt-2 [&_h3]:font-medium [&_section]:grid [&_section]:gap-1.5 [&_ul]:grid [&_ul]:list-disc [&_ul]:gap-1.5 [&_ul]:pl-5">
              {section.body}
            </div>
          </section>
        ))}
      </main>
    </div>
  );
}
