export interface NewsItem {
  slug: string;
  title: string;
  date: string;
  summary: string;
}

/** What staff write. */
export interface PostForm {
  title: string;
  slug: string;
  summary: string;
  body: string;
}

/** A post in the staff editor. */
export interface EditedPost {
  id: string;
  form: PostForm;
  published: boolean;
  /** Null until it's first published. After that, its address stays the same. */
  date: string | null;
  version: number;
}

export interface ManagedPost {
  id: string;
  title: string;
  slug: string;
  author: string | null;
  published: boolean;
  date: string | null;
  updated: string;
}

export const POST_LIMITS = { title: 120, slug: 80, summary: 300, body: 50_000 };

export const slugOf = (title: string) =>
  title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, POST_LIMITS.slug)
    .replace(/^-+|-+$/g, "");

export const newsDate = (date: string, month: "short" | "long" = "short") =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
    month,
    day: "numeric",
    year: month === "long" ? "numeric" : undefined,
    timeZone: "UTC",
  });
