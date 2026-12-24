/**
 * Pause for any live scene, whatever it draws with. A scene asks for animation frames and reads the
 * clock; while paused it gets no frame and time stands still, so it continues exactly where it stopped
 * instead of jumping. The scenes themselves know nothing about it.
 *
 * Every preview loads this ahead of its scene, so it stays small.
 */
export interface PlaybackHost {
  requestAnimationFrame(callback: FrameRequestCallback): number;
  cancelAnimationFrame(handle: number): void;
  readonly performance: { now(): number };
}

export interface Playback {
  setPaused(paused: boolean): void;
  /** Gives the host its own clock and frames back. */
  dispose(): void;
}

export function installPlayback(host: PlaybackHost): Playback {
  const { requestAnimationFrame, cancelAnimationFrame, performance } = host;
  const { now } = performance;
  const waiting = new Map<number, FrameRequestCallback>();
  let handle = 0;
  let pausedAt = 0;
  /** Time spent paused so far, which the scene must never see. */
  let skipped = 0;

  const ask = (id: number) =>
    requestAnimationFrame.call(host, (time) => {
      const callback = waiting.get(id);
      if (pausedAt || !callback) return;
      waiting.delete(id);
      callback(time - skipped);
    });

  host.requestAnimationFrame = (callback) => {
    waiting.set(++handle, callback);
    if (!pausedAt) ask(handle);
    return handle;
  };
  host.cancelAnimationFrame = (id) => {
    waiting.delete(id);
  };
  performance.now = () => (pausedAt || now.call(performance)) - skipped;

  const setPaused = (paused: boolean) => {
    if (paused === pausedAt > 0) return;
    const time = now.call(performance);
    if (paused) {
      pausedAt = time;
      return;
    }
    skipped += time - pausedAt;
    pausedAt = 0;
    for (const id of waiting.keys()) ask(id);
  };

  return {
    setPaused,
    dispose() {
      setPaused(false);
      Object.assign(host, { requestAnimationFrame, cancelAnimationFrame });
      performance.now = now;
    },
  };
}

/**
 * Lets the page around a preview pause it: the page marks its iframe `data-paused`, and the preview
 * follows the mark. A mark cannot be missed the way a message sent before the scene loads can. A preview
 * opened on its own, or rendered headless, has no frame and runs untouched.
 */
export function followFramePlayback(): (() => void) | undefined {
  const frame = window.frameElement;
  if (!frame) return;
  const playback = installPlayback(window);
  const follow = () => playback.setPaused(frame.hasAttribute('data-paused'));
  const observer = new MutationObserver(follow);
  observer.observe(frame, { attributeFilter: ['data-paused'] });
  follow();
  return () => {
    observer.disconnect();
    playback.dispose();
  };
}
