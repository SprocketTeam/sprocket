import type { PublicList } from "@sprocket/multiplayer/room";

// Tells the studio about public rooms (ADR 0091). It checks that the project is shared, and keeps the list.

const ANSWER_WITHIN = 5000;

export interface Studio {
  url: string;
  secret: string;
}

/** `code` is the room's own, from its address, so a player can't put another room on a list. */
export function publicListOf({ url, secret }: Studio, code: string): PublicList {
  const post = (share: string, body: object) =>
    fetch(`${url}/api/shared/${share}/rooms`, {
      method: "POST",
      headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
      body: JSON.stringify({ code, ...body }),
      signal: AbortSignal.timeout(ANSWER_WITHIN),
    });
  return {
    async tell(share, { players, capacity }, from) {
      const answer = await post(share, { players, capacity, ...(from && { from }) });
      if (answer.ok) return "listed";
      return answer.status === 404 || answer.status === 403 ? "no" : "later";
    },
    async remove(share) {
      await post(share, { closed: true });
    },
  };
}
