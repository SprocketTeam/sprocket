// One listener throwing must not stop the rest, or every view after it stops updating.
export function emit(listeners: Iterable<() => void>) {
  for (const listener of listeners) {
    try {
      listener();
    } catch (error) {
      reportError(error);
    }
  }
}
