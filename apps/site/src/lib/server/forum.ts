import { DOMAIN } from "@sprocket/course";

const FORUM = "https://github.com/SprocketTeam/sprocket/discussions";

/** The forum is GitHub Discussions for now, behind an address that can stay when it moves. */
export const toForum = ({ url }: Pick<Request, "url">): Response | null =>
  new URL(url).hostname === `forum.${DOMAIN}`
    ? new Response(null, { status: 302, headers: { location: FORUM } })
    : null;
