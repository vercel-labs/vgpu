import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installPlayback, type PlaybackHost } from './preview-playback';

/** A window whose clock and frames advance only when told to. */
function fakeHost() {
  let time = 1000;
  let nextHandle = 0;
  const asked = new Map<number, FrameRequestCallback>();
  const host = {
    requestAnimationFrame(callback: FrameRequestCallback) {
      nextHandle += 1;
      asked.set(nextHandle, callback);
      return nextHandle;
    },
    cancelAnimationFrame(handle: number) {
      asked.delete(handle);
    },
    performance: { now: () => time },
  } satisfies PlaybackHost;
  return {
    host: host as PlaybackHost,
    /** Lets `ms` pass and draws one frame. */
    frame(ms = 16) {
      time += ms;
      const due = [...asked.values()];
      asked.clear();
      for (const callback of due) callback(time);
    },
  };
}

describe('installPlayback', () => {
  let fake: ReturnType<typeof fakeHost>;
  let seen: { frame: number; clock: number }[];
  let playback: ReturnType<typeof installPlayback>;

  beforeEach(() => {
    fake = fakeHost();
    seen = [];
    playback = installPlayback(fake.host);
    const loop = (frame: number) => {
      seen.push({ frame, clock: fake.host.performance.now() });
      fake.host.requestAnimationFrame(loop);
    };
    fake.host.requestAnimationFrame(loop);
  });

  it('leaves a playing scene alone', () => {
    fake.frame();
    fake.frame();

    expect(seen).toEqual([{ frame: 1016, clock: 1016 }, { frame: 1032, clock: 1032 }]);
  });

  it('gives a paused scene no frame and no time, and continues where it stopped', () => {
    fake.frame();
    playback.setPaused(true);
    fake.frame(5000);
    fake.frame(5000);

    expect(seen).toHaveLength(1);
    expect(fake.host.performance.now()).toBe(1016);

    playback.setPaused(false);
    fake.frame();

    // One frame later for the scene, ten seconds later for the reader.
    expect(seen.at(-1)).toEqual({ frame: 1032, clock: 1032 });
  });

  it('draws once per frame after a pause shorter than a frame', () => {
    playback.setPaused(true);
    playback.setPaused(false);
    fake.frame();

    expect(seen).toHaveLength(1);
  });

  it('forgets a frame the scene cancelled while paused', () => {
    const callback = vi.fn();
    playback.setPaused(true);
    fake.host.cancelAnimationFrame(fake.host.requestAnimationFrame(callback));
    playback.setPaused(false);
    fake.frame();

    expect(callback).not.toHaveBeenCalled();
  });

  it('gives the window back its own clock', () => {
    playback.setPaused(true);
    fake.frame(500);
    playback.dispose();

    expect(fake.host.performance.now()).toBe(1500);
  });
});
