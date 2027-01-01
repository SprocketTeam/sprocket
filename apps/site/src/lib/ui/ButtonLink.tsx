import { Button } from "@sprocket/ui/chrome/button";
import { createLink } from "@tanstack/react-router";
import type { ComponentProps } from "react";

/** A link that looks like a button, to anywhere but a page of the site. The site's buttons are `lg`; `hero` is for the top of a page. */
export function ButtonAnchor({
  href,
  hero = false,
  size = "lg",
  className = "",
  ...props
}: Omit<ComponentProps<typeof Button>, "render" | "className"> & {
  href?: string;
  hero?: boolean;
  className?: string;
}) {
  return (
    <Button
      size={size}
      className={hero ? `h-10 px-5 text-sm ${className}` : className}
      render={<a href={href} />}
      {...props}
    />
  );
}

/** The same, to a page of the site. */
export const ButtonLink = createLink(ButtonAnchor);
