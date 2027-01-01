import "react";

declare module "react" {
  // CSS custom properties, like `--view-x`, in a style prop.
  interface CSSProperties {
    [property: `--${string}`]: string | number | undefined;
  }
}
