/** Says which animation frames to run so there are at most `max` a second; 0 runs them all. */
export function frameCap() {
  let next = 0;
  return (now: number, max: number) => {
    if (!(max > 0)) return true;
    const every = 1000 / max;
    // Frames land a little early or late, so one that's nearly due counts.
    if (now < next - 1) return false;
    // Keeps to the beat, so a screen that doesn't divide evenly still averages `max`.
    next = now - next > every ? now + every : next + every;
    return true;
  };
}
