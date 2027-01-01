import { MAX_URL_PARAMS, MAX_URL_PARAMS_LENGTH } from "@sprocket/course";
import type { UrlParams } from "@sprocket/lang";

/** A project's own address, on a page that plays one project. */
export interface ProjectLink {
  params: UrlParams;
  /** The address without parameters, and then these. Empty when nobody else could open it. */
  to(values: Record<string, string>): string;
}

let link: ProjectLink | undefined;

/** Unset in the studio, whose address isn't the project's. */
export const projectLink = () => link;
export const setProjectLink = (next: ProjectLink) => (link = next);

function withValues(url: URL, values: Record<string, string>) {
  for (const [name, value] of Object.entries(values)) if (name) url.searchParams.set(name, value);
  return url.href;
}

export interface ParamOptions {
  /** Names a script can't read or change. */
  reserved?: readonly string[];
  /** Shows the parameters in the address after a script changed them. */
  write?: (query: string) => void;
}

/** Reads and changes parameters, which stay here only when nothing writes them. */
export function urlParams(
  query: URLSearchParams,
  { reserved = [], write }: ParamOptions = {},
): UrlParams {
  const mine = new URLSearchParams([...query].filter(([name]) => !reserved.includes(name)));
  const text = () => mine.toString();
  return {
    get: (name) => mine.get(name) ?? undefined,
    keys: () => [...new Set(mine.keys())],
    set(name, value) {
      if (!name) throw new RangeError("A URL parameter needs a name.");
      if (reserved.includes(name))
        throw new RangeError(`Signing in uses the URL parameter \`${name}\`. Pick another name.`);
      const before = text();
      if (value === undefined) mine.delete(name);
      else mine.set(name, value);
      if (text() === before) return;
      if (
        value !== undefined &&
        (mine.size > MAX_URL_PARAMS || text().length > MAX_URL_PARAMS_LENGTH)
      ) {
        for (const key of new Set(mine.keys())) mine.delete(key);
        for (const [key, old] of new URLSearchParams(before)) mine.append(key, old);
        throw new RangeError(
          `A project's URL can hold ${MAX_URL_PARAMS} parameters and ${MAX_URL_PARAMS_LENGTH.toLocaleString("en-US")} characters.`,
        );
      }
      write?.(text());
    },
  };
}

/** Browsers refuse an address that changes too often, so only the last change in a while is shown. */
export function later(show: (query: string) => void, wait = 300) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last = "";
  return (query: string) => {
    last = query;
    timer ??= setTimeout(() => {
      timer = undefined;
      show(last);
    }, wait);
  };
}

/** An exported page: its own address. */
export function pageLink(address: string, inApp: boolean, options: ParamOptions = {}): ProjectLink {
  const url = new URL(address);
  const params = urlParams(new URLSearchParams(url.search), options);
  url.search = url.hash = "";
  const shared = /^https?:$/.test(url.protocol) && !inApp;
  return { params, to: (values) => (shared ? withValues(new URL(url), values) : "") };
}

/** The parameter of an embed's address that holds the project's own, so the two can't mix. */
export const VALUES = "values";

/**
 * An embed: `page` is the shared project's page, which takes values in its own address. Without
 * one, the link is the embed's address.
 */
export function embedLink(address: string, page?: string, options: ParamOptions = {}): ProjectLink {
  const url = new URL(address);
  const params = urlParams(new URLSearchParams(url.searchParams.get(VALUES) ?? ""), options);
  url.hash = "";
  url.searchParams.delete(VALUES);
  return {
    params,
    to(values) {
      if (page) return withValues(new URL(page), values);
      const to = new URL(url);
      const inside = new URLSearchParams(Object.entries(values).filter(([name]) => name));
      if (inside.size) to.searchParams.set(VALUES, inside.toString());
      return to.href;
    },
  };
}
