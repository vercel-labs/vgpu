import { expect, test, vi } from 'vitest';
import { clientAddress, createWindow } from './search-limits';

test('limits callers independently, bounds anonymous traffic and resets after a minute', () => {
  vi.useFakeTimers();
  try {
    const take = createWindow(1, 3);
    expect(take('a')).toBe(0);
    vi.advanceTimersByTime(1200);
    expect(take('a')).toBe(59);
    expect(take('b')).toBe(0);
    expect(take()).toBe(0);
    expect(take('c')).toBe(59);
    vi.advanceTimersByTime(58800);
    expect(take('a')).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

test('recognizes the managed client address only on Vercel', () => {
  const headers = new Headers({ 'x-vercel-forwarded-for': '192.0.2.1' });
  try {
    vi.stubEnv('VERCEL', '0');
    expect(clientAddress(headers)).toBeUndefined();
    vi.stubEnv('VERCEL', '1');
    expect(clientAddress(headers)).toBe('192.0.2.1');
  } finally {
    vi.unstubAllEnvs();
  }
});
