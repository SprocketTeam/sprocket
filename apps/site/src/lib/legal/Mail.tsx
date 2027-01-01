import { DOMAIN } from "@sprocket/course";

/** Our inboxes. Privacy is only for someone's data, and support is for everything else. */
export function Mail({ to }: { to: "privacy" | "security" | "support" }) {
  const address = `${to}@${DOMAIN}`;
  return <a href={`mailto:${address}`}>{address}</a>;
}
