import { redirect, type ParsedLocation } from "@tanstack/react-router";

/** For the addresses that someone's own pages had before `/dashboard`. */
export function toDashboard({ location }: { location: ParsedLocation }): never {
  const rest = location.publicHref.replace(/^\/home(?![^?#])/, "");
  throw redirect({ href: `/dashboard${rest}`, statusCode: 308 });
}

/** `/signin?verify` was the address of `/confirm`. */
export function toConfirm({ location }: { location: ParsedLocation }) {
  const search = new URLSearchParams(location.searchStr);
  if (!search.has("verify")) return;
  search.delete("verify");
  throw redirect({ href: `/confirm${search.size ? `?${search}` : ""}`, statusCode: 308 });
}

/** The same for staff's pages, which had other names. */
export const movedTo =
  (path: string) =>
  ({ location }: { location: ParsedLocation }): never => {
    throw redirect({ href: `${path}${location.searchStr}`, statusCode: 308 });
  };
