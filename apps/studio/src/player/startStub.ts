// The player has no server: stands in for TanStack Start's server helpers.
export const createIsomorphicFn = () => ({
  server() {
    return this;
  },
  client: <T>(fn: T) => fn,
});

export const getRequestHeader = (_name: string): string | undefined => undefined;
