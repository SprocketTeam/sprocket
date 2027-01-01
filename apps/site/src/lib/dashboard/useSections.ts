import { useRouter } from "@tanstack/react-router";
import { useRef, useState } from "react";
import type { Placed } from "./home.ts";
import { sendHome } from "./saveHome.ts";

/** Home's sections, which change on the page at once and are saved after that. */
export function useSections(saved: Placed[]) {
  const router = useRouter();
  const [problem, setProblem] = useState<string>();
  /** Shown while it saves. */
  const [picked, setPicked] = useState<Placed[]>();
  const saving = useRef<{
    turn: number;
    last: Promise<string | undefined>;
    reload?: Promise<void>;
  }>({ turn: 0, last: Promise.resolve(undefined) });

  async function save(sections: Placed[] | null) {
    const now = saving.current;
    const turn = ++now.turn;
    if (sections) setPicked(sections);
    setProblem(undefined);
    // One at a time, so an earlier order never arrives after a later one.
    now.last = now.last.then(() => sendHome({ sections }));
    const wrong = await now.last;
    if (turn !== now.turn) return;
    setProblem(wrong);
    // One that already runs may have read the order from before.
    await now.reload;
    if (turn !== now.turn) return;
    if (!wrong) await (now.reload = router.invalidate());
    if (turn === now.turn) setPicked(undefined);
  }

  return { sections: picked ?? saved, save: (next: Placed[] | null) => void save(next), problem };
}
