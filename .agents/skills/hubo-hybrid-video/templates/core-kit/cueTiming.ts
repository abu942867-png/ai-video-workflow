/** Local frames inside the shot. Word spans are left-closed and right-open. */
export type CueSpan = readonly [number, number] | { startFrame: number; endFrame: number };

export function durationOf(frames: number, name: string) {
  if (!Number.isInteger(frames) || frames < 2) {
    throw new Error(name + " 的 durationInFrames 须为至少 2 的整数");
  }
  return frames;
}

export function frameSpan(value: CueSpan | undefined, fallback: readonly [number,number],
  duration: number, name: string): [number, number] {
  const cue = value ?? fallback;
  const [a, b] = "startFrame" in cue ? [cue.startFrame, cue.endFrame] : cue;
  if (![a, b].every(Number.isFinite) || a < 0 || b <= a || b > duration) {
    throw new Error(name + " 区间必须递增且在本镜内，收到 [" + a + ", " + b + ")");
  }
  return [a, b];
}

export function shotClock(localFrame: number, duration: number, nativeFrames: number) {
  durationOf(duration, "镜头");
  return Math.max(0, Math.min(1, localFrame / (duration - 1))) * (nativeFrames - 1);
}

export function frameList(frames: readonly number[], duration: number, name: string) {
  if (frames.some((f, i) => !Number.isInteger(f) || f < 0 || f >= duration || (i > 0 && f <= frames[i-1]))) {
    throw new Error(name + " 帧号须为本镜内严格递增的整数");
  }
  return frames;
}
