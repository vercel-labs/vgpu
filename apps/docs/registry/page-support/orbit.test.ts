import { expect, test, vi } from 'vitest';

import { installPageOrbit, lookDirection, orbitEye, type PageOrbitOptions } from './orbit';

function install(options?: PageOrbitOptions) {
  const listeners = new Map<string, EventListener>();
  const orbit = installPageOrbit({
    addEventListener: (type, listener) => void listeners.set(type, listener),
    removeEventListener: (type) => void listeners.delete(type),
    style: { cursor: '' },
  }, options);
  const emit = (type: string, event: Record<string, unknown>) =>
    listeners.get(type)?.({ preventDefault: vi.fn(), ...event } as unknown as Event);
  /** The offsets once the easing has settled. */
  const settle = () => {
    for (let i = 0; i < 60; i++) orbit.update(0.1);
    return { ...orbit.update(0.1) };
  };
  return {
    orbit, listeners, emit, settle,
    drag(x: number, y: number) {
      emit('pointerdown', { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 0, clientY: 0 });
      emit('pointermove', { pointerId: 1, clientX: x, clientY: y });
      emit('pointerup', { pointerId: 1 });
      return settle();
    },
    key(key: string) {
      emit('keydown', { key });
      return settle();
    },
  };
}

/** A camera at the origin that looks along -Z: +X is on its right, +Y is up. */
const AHEAD = [0, 0, -1] as const;

test('with no input the offsets are exactly the authored camera', () => {
  for (const mode of ['orbit', 'look'] as const) {
    expect(install({ mode }).settle()).toEqual({ yaw: 0, pitch: 0, zoom: 1 });
  }
  expect(orbitEye([1, 2, 3], [0, 1, 0])).toEqual([1, 2, 3]);
  expect(lookDirection(AHEAD)).toEqual([0, 0, -1]);
});

test('look: the scene follows the pointer on both axes', () => {
  // Pulling the scene right brings what was on the left into view; pulling it down, what was above.
  expect(lookDirection(AHEAD, install({ mode: 'look' }).drag(60, 0))[0]).toBeLessThan(-0.1);
  expect(lookDirection(AHEAD, install({ mode: 'look' }).drag(-60, 0))[0]).toBeGreaterThan(0.1);
  expect(lookDirection(AHEAD, install({ mode: 'look' }).drag(0, 60))[1]).toBeGreaterThan(0.1);
  expect(lookDirection(AHEAD, install({ mode: 'look' }).drag(0, -60))[1]).toBeLessThan(-0.1);
});

test('look: the arrow keys turn the head their own way', () => {
  expect(lookDirection(AHEAD, install({ mode: 'look' }).key('ArrowLeft'))[0]).toBeLessThan(-0.1);
  expect(lookDirection(AHEAD, install({ mode: 'look' }).key('ArrowRight'))[0]).toBeGreaterThan(0.1);
  expect(lookDirection(AHEAD, install({ mode: 'look' }).key('ArrowUp'))[1]).toBeGreaterThan(0.1);
  expect(lookDirection(AHEAD, install({ mode: 'look' }).key('ArrowDown'))[1]).toBeLessThan(-0.1);
});

test('orbit: dragging turns the object with the pointer, so the eye goes the other way', () => {
  const eye = [0, 0, 5] as const;
  const pivot = [0, 0, 0] as const;
  expect(orbitEye(eye, pivot, install().drag(60, 0))[0]).toBeLessThan(-0.5);
  expect(orbitEye(eye, pivot, install().drag(0, 60))[1]).toBeGreaterThan(0.5);
  expect(orbitEye(eye, pivot, install().key('ArrowUp'))[1]).toBeGreaterThan(0.5);
});

test('input stays inside the ranges, and look mode never zooms', () => {
  const view = install({ yaw: [-0.2, 0.2], pitch: [-0.1, 0.3], zoom: [0.8, 1.2] });
  expect(view.drag(-5000, 5000)).toEqual({ yaw: 0.2, pitch: 0.3, zoom: 1 });
  view.emit('wheel', { deltaY: 1e5, deltaMode: 0 });
  expect(view.settle().zoom).toBe(1.2);

  const look = install({ mode: 'look' });
  const preventDefault = vi.fn();
  look.emit('wheel', { deltaY: 500, deltaMode: 0, preventDefault });
  expect(look.settle().zoom).toBe(1);
  // The page keeps scrolling over a view that does not zoom.
  expect(preventDefault).not.toHaveBeenCalled();
});

test('dispose removes every listener', () => {
  const { orbit, listeners } = install();
  expect(listeners.size).toBe(6);
  orbit.dispose();
  expect(listeners.size).toBe(0);
});
