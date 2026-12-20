import { expect, test } from 'vitest';
import { enabled, rankVectors, cases } from './compare';

test('only the experiment branch can run on Vercel previews', () => {
  const env = { VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'astra/registry-search-preview' };
  expect(enabled(env)).toBe(true);
  expect(enabled({ ...env, VERCEL_ENV: 'production' })).toBe(false);
  expect(enabled({ ...env, VERCEL_GIT_COMMIT_REF: 'canary' })).toBe(false);
  expect(enabled({})).toBe(false);
});

test('ranks each query by cosine, not vector length, without ranking other queries', () => {
  expect(
    rankVectors(
      ['a', 'b', 'c', 'd'],
      [
        [20, 20],
        [0, 1],
        [1, 0],
        [-1, 0],
        [2, 0],
        [0, 2],
      ],
      2,
    ),
  ).toEqual([
    ['c', 'a', 'b'],
    ['b', 'a', 'c'],
  ]);
  for (const bad of [[], [[1], [0]], [[1], [1, 2]], [[1], [NaN]]]) {
    expect(() => rankVectors(['a'], bad, 1)).toThrow();
  }
  expect(new Set(cases.map((c) => c.query)).size).toBe(24);
});
