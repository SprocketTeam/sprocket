import { PRODUCT, siteUrl, studioUrl } from "@sprocket/course";
import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: ({ href, className, ...props }) => (
        <span className={className}>
          <span className="font-heading text-base font-semibold tracking-tight">
            <a href={siteUrl()} title={`${PRODUCT} home page`}>
              {PRODUCT}
            </a>{" "}
            <a {...props} href={href} className="font-normal text-muted-fg">
              Docs
            </a>
          </span>
        </span>
      ),
    },
    links: [
      { text: "Dashboard", url: `${siteUrl()}/dashboard`, external: true },
      { text: "Open Studio", url: studioUrl(), external: true },
    ],
  };
}
