/** The whole text of a line that may be cut off, for its title. */
export const textTitle = (children: unknown) =>
  typeof children === "string" ? children : undefined;
