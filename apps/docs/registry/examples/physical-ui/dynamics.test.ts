import { expect, test } from 'vitest';

import {
  approach,
  blackBody,
  calm,
  depthScale,
  lampExposure,
  lampHeight,
  lampPower,
  PRESS,
  stepSpring,
  VALUE,
  type Spring,
} from './dynamics';

function run(spring: Spring, target: number, seconds: number, config = PRESS, dt = 1 / 60) {
  let peak = spring.value;
  for (let t = 0; t < seconds; t += dt) peak = Math.max(peak, stepSpring(spring, target, dt, config));
  return peak;
}

test('a key press overshoots and settles exactly on its target', () => {
  const spring = { value: 0, velocity: 0 };
  const peak = run(spring, 1, 1);
  expect(peak).toBeGreaterThan(1.02);
  expect(spring).toEqual({ value: 1, velocity: 0 });
});

test('reduced motion springs never overshoot', () => {
  const spring = { value: 0, velocity: 0 };
  expect(run(spring, 1, 1, calm(PRESS))).toBeLessThanOrEqual(1);
  expect(spring.value).toBe(1);
});

test('springs are stable for long and zero-length frames', () => {
  const spring = { value: 0, velocity: 0 };
  stepSpring(spring, 1, 5, VALUE);
  expect(Number.isFinite(spring.value)).toBe(true);
  const before = { ...spring };
  stepSpring(spring, 1, 0, VALUE);
  expect(spring).toEqual(before);
});

test('approach is frame-rate independent', () => {
  let a = 0;
  for (let i = 0; i < 60; i++) a = approach(a, 1, 1 / 60, 0.2);
  let b = 0;
  for (let i = 0; i < 120; i++) b = approach(b, 1, 1 / 120, 0.2);
  expect(a).toBeCloseTo(b, 10);
  expect(approach(0, 1, 0.1, 0)).toBe(1);
});

test('black body colours run warm to cool, brightest channel 1', () => {
  const warm = blackBody(2000);
  const cool = blackBody(9000);
  expect(Math.max(...warm)).toBeCloseTo(1, 6);
  expect(Math.max(...cool)).toBeCloseTo(1, 6);
  expect(warm[0]).toBeGreaterThan(warm[2]);
  expect(cool[2]).toBeGreaterThan(cool[0]);
});

test('lamp mappings stay in their ranges', () => {
  expect(lampHeight(0)).toBeLessThan(lampHeight(1));
  expect(lampPower(0)).toBeGreaterThan(0);
  expect(depthScale(0.5)).toBeCloseTo(1, 6);
  expect(lampExposure(lampHeight(0.55))).toBeCloseTo(1, 6);
  // A high lamp floods flat surfaces, so it gets less exposure than a low one.
  expect(lampExposure(lampHeight(1))).toBeLessThan(lampExposure(lampHeight(0)));
  for (const height of [0, 0.25, 0.5, 0.75, 1]) {
    const exposure = lampExposure(lampHeight(height));
    expect(exposure).toBeGreaterThanOrEqual(0.7);
    expect(exposure).toBeLessThanOrEqual(1.5);
  }
});
