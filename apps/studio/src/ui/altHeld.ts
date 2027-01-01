import { useEffect, useState } from "react";

/** Whether Option/Alt is held, for buttons whose action changes with it. */
export function useAltHeld() {
  const [alt, setAlt] = useState(false);
  useEffect(() => {
    const track = (e: KeyboardEvent) => setAlt(e.altKey);
    const reset = () => setAlt(false);
    window.addEventListener("keydown", track);
    window.addEventListener("keyup", track);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("keydown", track);
      window.removeEventListener("keyup", track);
      window.removeEventListener("blur", reset);
    };
  }, []);
  return alt;
}
