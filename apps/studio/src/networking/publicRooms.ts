import { shareFileUrl } from "@sprocket/course";
import { cleanCode } from "@sprocket/multiplayer";

// A shared project's public rooms (ADR 0091), as a running game sees them.

export interface PublicRoom {
  code: string;
  players: number;
  capacity: number;
}

const ANSWER_WITHIN = 6000;
/** A script that asks every frame gets the same list for this long. */
export const ASK_EVERY = 10_000;
const PROBLEM = "Couldn't get the public rooms. Try again in a moment.";

const isRoom = (value: unknown): value is PublicRoom => {
  const room = value as PublicRoom | null;
  return (
    typeof room?.code === "string" &&
    cleanCode(room.code) === room.code &&
    Number.isInteger(room.players) &&
    Number.isInteger(room.capacity)
  );
};

export class PublicRooms {
  rooms: PublicRoom[] = [];
  private asked: { share: string; at: number; answer: Promise<string> } | undefined;

  /** Gets the list. Settles with why it couldn't, or empty text. */
  find(share: string): Promise<string> {
    const { asked } = this;
    if (asked?.share === share && performance.now() - asked.at < ASK_EVERY) return asked.answer;
    const next = { share, at: performance.now(), answer: this.ask(share) };
    this.asked = next;
    return next.answer;
  }

  seats(typed: string) {
    const code = cleanCode(typed);
    return this.rooms.find((room) => room.code === code) ?? { players: 0, capacity: 0 };
  }

  forget() {
    this.rooms = [];
    this.asked = undefined;
  }

  private async ask(share: string): Promise<string> {
    let rooms: unknown;
    try {
      const response = await fetch(new URL("rooms", shareFileUrl(share, location.origin)), {
        credentials: "omit",
        signal: AbortSignal.timeout(ANSWER_WITHIN),
      });
      // A project that isn't shared anymore has no rooms.
      if (response.status === 404) rooms = [];
      else if (response.ok) ({ rooms } = (await response.json()) as { rooms?: unknown });
    } catch {
      rooms = undefined;
    }
    this.rooms = Array.isArray(rooms) ? rooms.filter(isRoom) : [];
    return Array.isArray(rooms) ? "" : PROBLEM;
  }
}
