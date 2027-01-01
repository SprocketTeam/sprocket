import { ButtonLink } from "#lib/ui/ButtonLink.tsx";

/** Goes through the pages of the list that this address shows. */
export function Pager({
  page,
  more,
  search = {},
}: {
  page: number;
  more: boolean;
  /** The rest of the address, which every page keeps. */
  search?: Record<string, string | undefined>;
}) {
  if (page === 1 && !more) return null;
  return (
    <nav aria-label="Pages" className="flex gap-2">
      {page > 1 && (
        <ButtonLink
          to="."
          search={{ ...search, page: page === 2 ? undefined : String(page - 1) }}
          variant="outline"
        >
          Newer
        </ButtonLink>
      )}
      {more && (
        <ButtonLink to="." search={{ ...search, page: String(page + 1) }} variant="outline">
          Older
        </ButtonLink>
      )}
    </nav>
  );
}
