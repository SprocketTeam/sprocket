import { useEffect, useState } from "react";

const SHOWS_MS = 2000;

/** True for a moment after `mark()`, for a button that turns into a tick. */
export function useDone(): [done: boolean, mark: () => void] {
  const [count, setCount] = useState(0);
  const [over, setOver] = useState(0);
  useEffect(() => {
    if (!count) return;
    const timer = setTimeout(() => setOver(count), SHOWS_MS);
    return () => clearTimeout(timer);
  }, [count]);
  return [count !== over, () => setCount((n) => n + 1)];
}
