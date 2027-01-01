import { linkRule } from "../links/rule.ts";

/**
 * A project can send what someone types to any address, so web requests and connections are off for
 * a child's account and one without a known age, by the same rule as links (ADR 0117).
 */
export const webOff = () => linkRule() === "off" || linkRule() === "waiting";

export const WEB_OFF = "This account can't use web requests or connections.";
