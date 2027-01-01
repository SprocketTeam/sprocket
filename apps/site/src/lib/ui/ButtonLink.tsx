import type { Button } from "@sprocket/ui/chrome/button";
import { buttonVariants } from "@sprocket/ui/lib/button-variants";
import { cn } from "@sprocket/ui/lib/utils";
import { createLink } from "@tanstack/react-router";
import type { ComponentProps } from "react";

/** A link that looks like a button, to anywhere but a page of the site. The site's buttons are `lg`; `hero` is for the top of a page. */
export function ButtonAnchor({
  hero = false,
  size = "lg",
  variant,
  className,
  ...props
}: ComponentProps<"a"> &
  Pick<ComponentProps<typeof Button>, "variant" | "size"> & { hero?: boolean }) {
  return (
    <a
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), hero && "h-10 px-5 text-sm", className)}
      {...props}
    />
  );
}

/** The same, to a page of the site. */
export const ButtonLink = createLink(ButtonAnchor);
