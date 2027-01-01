// What someone's Home shows, and which page opens first (ADR 0076).

export type Start = "home" | "explore" | "academy" | "cloud" | "studio";
export type HomeSection = "projects" | "academy" | "templates" | "explore" | "news";

export interface HomeSettings {
  start: Start;
  /** Every section in their order, also hidden ones. Null has the ones that suit the account. */
  sections: Placed[] | null;
}

export interface Placed {
  id: HomeSection;
  shown: boolean;
}

export const STARTS: { value: Start; label: string }[] = [
  { value: "home", label: "Home" },
  { value: "explore", label: "Explore" },
  { value: "academy", label: "Academy" },
  { value: "cloud", label: "Sprocket Cloud" },
  { value: "studio", label: "Studio" },
];

export const SECTION_NAMES: Record<HomeSection, string> = {
  projects: "Recent projects",
  academy: "Academy",
  templates: "Templates",
  explore: "Explore",
  news: "What's new",
};
export const SECTIONS = Object.keys(SECTION_NAMES) as HomeSection[];

/** Someone new needs a place to start, and someone with projects wants to get back to them. */
export const defaultSections = (hasProjects: boolean): Placed[] => [
  { id: "projects", shown: hasProjects },
  { id: "academy", shown: true },
  ...(hasProjects
    ? (["explore", "templates", "news"] as const)
    : (["templates", "explore", "news"] as const)
  ).map((id) => ({ id, shown: true })),
];

/** Older ones are only the names of what shows, so anything missing is hidden and goes last. */
function readSections(value: unknown[]): Placed[] {
  const placed = new Map<HomeSection, boolean>();
  for (const item of value) {
    const { id, shown } = (
      typeof item === "string" ? { id: item, shown: true } : (item ?? {})
    ) as Record<string, unknown>;
    const known = SECTIONS.find((section) => section === id);
    if (known && !placed.has(known)) placed.set(known, shown === true);
  }
  for (const id of SECTIONS) if (!placed.has(id)) placed.set(id, false);
  return [...placed].map(([id, shown]) => ({ id, shown }));
}

const isStart = (value: unknown): value is Start => STARTS.some((s) => s.value === value);

/** Reads saved or sent settings, leaving out anything that isn't offered. */
export function readHome(value: unknown): HomeSettings {
  const { start, sections } = (value && typeof value === "object" ? value : {}) as {
    start?: unknown;
    sections?: unknown;
  };
  return {
    start: isStart(start) ? start : "home",
    sections: Array.isArray(sections) ? readSections(sections) : null,
  };
}
