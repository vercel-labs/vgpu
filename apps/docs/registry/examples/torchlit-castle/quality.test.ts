import { expect, it } from 'vitest';
import { createGovernor, createLimiter, type Mode } from './quality';

it('draws at most 60 frames a second, evenly, on any display', () => {
  for (const hertz of [50, 60, 75, 90, 120, 144, 165]) {
    const due = createLimiter(), shown: number[] = [];
    for (let i = 0; i < hertz * 20; i++) {
      const now = 1000 + (i * 1000) / hertz;
      if (due(now + 0.3 * Math.sin(i * 2.4))) shown.push(now);
    }
    const gaps = shown.slice(hertz).map((now, i) => now - shown[hertz + i - 1]!);
    expect(Math.abs(shown.length / 20 - Math.min(hertz, 60)), `${hertz} Hz`).toBeLessThan(1.2);
    expect(Math.max(...gaps), `${hertz} Hz`).toBeLessThan(1.75 * Math.max(1000 / hertz, 1000 / 60));
  }
});

// Made-up GPUs at 3840 x 2160. A frame costs 1 + 0.75 ms a megapixel at high quality and 0.6 + 0.42 at
// low, as measured on an Apple M5 Max, times how much slower this one is at that moment.
const AREA = 8.3e6, BOUNDS = { high: { least: AREA * 0.5, most: AREA }, low: { least: AREA * 0.25, most: AREA * 0.55 } };
function play(seconds: number, slower: (time: number) => number, mode: Mode = 'auto') {
  const governor = createGovernor({ start: 5e6, bounds: BOUNDS, mode }), log: { time: number; size: string; late: boolean }[] = [];
  for (let now = 0; now < seconds * 1000;) {
    const mp = governor.pixels / 1e6, ms = (governor.tier === 'high' ? 1 + 0.75 * mp : 0.6 + 0.42 * mp) * slower(now / 1000), refreshes = Math.max(1, Math.ceil((ms * 60) / 1000 - 0.02));
    now += (refreshes * 1000) / 60;
    governor.gpu(ms);
    governor.frame(now);
    log.push({ time: now / 1000, size: `${governor.tier} ${mp.toFixed(1)}`, late: refreshes > 1 });
  }
  return { at: (time: number) => log.filter((f) => f.time <= time).at(-1)!.size, late: log.filter((f) => f.time > 20 && f.late).length / log.filter((f) => f.time > 20).length };
}

it('finds what a GPU can draw at 60 frames a second', () => {
  expect(play(60, () => 1).at(20)).toBe('high 8.3');
  const middling = play(300, () => 2.7);
  expect(middling.at(299)).toMatch(/^high/);
  expect(middling.late).toBeLessThan(0.03);
  const weak = play(300, () => 5);
  expect(weak.at(299)).toMatch(/^low/);
  expect(weak.late).toBeLessThan(0.03);
  expect(play(60, () => 30).at(30)).toBe('low 2.1');
});

it('comes back after something else kept the GPU busy', () => {
  const busy = play(120, (t) => (t > 30 && t < 45 ? 8 : 1));
  expect(busy.at(44)).toMatch(/^low/);
  expect(busy.at(75)).toBe('high 8.3');
  expect(play(60, (t) => (t > 2 && t < 5 ? 6 : 1)).at(40)).toBe('high 8.3');
  // Short interruptions must not add up to a picture that only ever gets blurrier.
  expect(['high 8.3', 'high 6.0', 'high 5.9']).toContain(play(300, (t) => (t % 20 < 1.2 ? 6 : 1)).at(299));
});

it('leaves a chosen quality alone, however slow', () => {
  expect(play(60, () => 30, 'high').at(60)).toBe('high 8.3');
  expect(play(60, () => 30, 'low').at(60)).toBe('low 4.6');
});
