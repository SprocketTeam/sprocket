import { hintFor } from "@sprocket/ui/lib/hint-for";
import { useContext, type ComponentProps } from "react";
import { pressLink } from "./press.ts";
import { planLink, TeamLinks, useLinkRule } from "./rule.ts";

/**
 * A link to an address that someone wrote (ADR 0117). Unless the viewer may just open it, the page
 * has no address for the browser's own menu, a drag, or a middle click to use.
 */
export function OutsideLink({
  address,
  onClick,
  onAuxClick,
  onKeyDown,
  title,
  ...props
}: Omit<ComponentProps<"a">, "href" | "target" | "rel"> & { address: string }) {
  const rule = useLinkRule();
  const ours = useContext(TeamLinks);
  const { href, press } = planLink(address, ours ? "open" : rule, location.origin);
  if (!press)
    return (
      <a
        {...props}
        {...hintFor(title)}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={onClick}
        onAuxClick={onAuxClick}
        onKeyDown={onKeyDown}
      />
    );
  const off = press.kind === "off";
  return (
    <a
      tabIndex={0}
      {...props}
      // A Button gives what it draws its own role, and this is still a link.
      role="link"
      aria-disabled={off || undefined}
      {...hintFor(off ? undefined : title)}
      onClick={(e) => {
        onClick?.(e);
        void pressLink(e.currentTarget, address, press);
      }}
      onAuxClick={(e) => {
        onAuxClick?.(e);
        if (e.button === 1) void pressLink(e.currentTarget, address, press);
      }}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (e.key !== "Enter" || e.defaultPrevented) return;
        e.preventDefault();
        e.currentTarget.click();
      }}
    />
  );
}
