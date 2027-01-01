import { spotlight } from "@sprocket/ui/lib/spotlight";
import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";

function highlight() {
  let id = window.location.hash.slice(1);
  try {
    id = decodeURIComponent(id);
  } catch {}
  if (id) spotlight(document.getElementById(id));
}

/** Highlights the heading that a link jumped to, then fades. */
export function JumpHighlight() {
  const router = useRouter();
  useEffect(() => {
    highlight();
    return router.subscribe("onRendered", highlight);
  }, [router]);
  return null;
}
