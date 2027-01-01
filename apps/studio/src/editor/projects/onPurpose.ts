let onPurpose = false;

/** For a page change someone asked for, like signing in: only unsaved work asks first. */
export function leaveOnPurpose(go: () => void) {
  onPurpose = true;
  // A link that didn't leave (a download, a blocked page) mustn't turn the question off for good.
  setTimeout(() => (onPurpose = false), 2000);
  go();
}

export const leavingOnPurpose = () => onPurpose;
