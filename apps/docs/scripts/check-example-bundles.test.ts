import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { expect, test } from 'vitest';

const script = fileURLToPath(new URL('./check-example-bundles.mjs', import.meta.url));
const slugs = [
  'gradient',
  'triangle-led-front',
  'anti-aliasing',
  'black-hole',
  'fluid',
  'instanced-rendering',
  'batch-rendering',
  'fft-ocean',
  'raymarched-fractal',
];

function writeFixture(options: {
  budgetCoverageMismatch?: boolean;
  foreign?: boolean;
  oversized?: boolean;
  staleChunks?: boolean;
  markerRoot?: string;
} = {}) {
  const markerRoot = options.markerRoot ?? 'apps/docs';
  const root = mkdtempSync(path.join(tmpdir(), 'example-bundles-'));
  const chunks = path.join(root, 'chunks');
  mkdirSync(chunks);

  // A source tree the fixture controls the timestamps of, so the freshness
  // check can be exercised without touching the real one.
  const source = path.join(root, 'source');
  mkdirSync(path.join(source, 'registry', 'examples', 'gradient'), { recursive: true });
  mkdirSync(path.join(source, 'lib'), { recursive: true });
  const sourceFile = path.join(source, 'registry', 'examples', 'gradient', 'renderer.ts');
  const slugsFile = path.join(source, 'lib', 'example-slugs.ts');
  writeFileSync(sourceFile, 'export const renderer = 1;\n');
  writeFileSync(slugsFile, `export const exampleSlugs = ${JSON.stringify(slugs)} as const;\n`);

  const loaders = slugs.map((slug, index) => {
    const property = slug.includes('-') ? JSON.stringify(slug) : slug;
    return `${property}:()=>e.A(${index + 1})`;
  }).join(',');
  const manifests = slugs.map((slug, index) => `,${index + 1},()=>Promise.all(["static/chunks/${slug}.js"].map(x=>x))`).join('');
  writeFileSync(path.join(chunks, 'host.js'), `let a={${loaders}};${manifests}`);

  for (const slug of slugs) {
    const foreignMarker = options.foreign && slug === 'gradient'
      ? `${markerRoot}/registry/examples/fluid/renderer.ts`
      : `${markerRoot}/registry/examples/${slug}/renderer.ts`;
    const padding = options.oversized && slug === 'gradient'
      ? Array.from({ length: 5_000 }, (_, index) => `${index.toString(36).padStart(6, '0')}-${(index * 7919).toString(36)}`).join('|')
      : '';
    writeFileSync(path.join(chunks, `${slug}.js`), `${foreignMarker}\n${padding}`);
  }

  const budgetsPath = path.join(root, 'budgets.json');
  writeFileSync(budgetsPath, JSON.stringify({
    $comment: 'Fixture metadata must survive measured baseline updates.',
    sharedHost: { gzipBytes: 0, maxGrowthBytes: 1_000_000 },
    examples: Object.fromEntries(slugs
      .filter((slug) => !options.budgetCoverageMismatch || slug !== 'fft-ocean')
      .map((slug) => [slug, options.oversized && slug === 'gradient' ? 1 : 1_000_000])),
    exampleGrowth: { percent: 0, minimumBytes: options.oversized ? 0 : 1_000_000 },
  }));

  // Fresh by default: the source predates the chunks, as it would right after
  // a build. `staleChunks` reverses that, i.e. someone edited and did not build.
  const chunkTime = new Date('2026-01-02T00:00:00Z');
  const originalTime = new Date('2026-01-01T00:00:00Z');
  const sourceTime = options.staleChunks ? new Date('2026-01-03T00:00:00Z') : originalTime;
  utimesSync(sourceFile, sourceTime, sourceTime);
  utimesSync(slugsFile, originalTime, originalTime);
  for (const name of ['host.js', ...slugs.map((slug) => `${slug}.js`)]) {
    utimesSync(path.join(chunks, name), chunkTime, chunkTime);
  }

  return { chunks, budgetsPath, source };
}

function runFixture(fixture: ReturnType<typeof writeFixture>, args: string[] = []) {
  return spawnSync(process.execPath, [script, ...args], {
    encoding: 'utf8',
    env: {
      ...process.env,
      VGPU_EXAMPLE_CHUNKS_DIR: fixture.chunks,
      VGPU_EXAMPLE_BUDGETS_FILE: fixture.budgetsPath,
      VGPU_EXAMPLE_SOURCE_DIR: fixture.source,
    },
  });
}

test('fails when one preview chunk contains another example', () => {
  const result = runFixture(writeFixture({ foreign: true }));

  expect(result.status).toBe(1);
  expect(result.stderr).toContain("contains another example's renderer/WGSL: fluid");
});

test('fails when one preview chunk contains another example in the docs-next tree', () => {
  const result = runFixture(writeFixture({ foreign: true, markerRoot: 'apps/docs-next' }));

  expect(result.status).toBe(1);
  expect(result.stderr).toContain("contains another example's renderer/WGSL: fluid");
});

test('fails when one preview chunk exceeds its gzip budget', () => {
  const result = runFixture(writeFixture({ oversized: true }));

  expect(result.status).toBe(1);
  expect(result.stderr).toContain('/preview/gradient chunks are');
  expect(result.stderr).toContain('budget is 1 B');
});

test('fails when a canonical preview has no bundle budget', () => {
  const result = runFixture(writeFixture({ budgetCoverageMismatch: true }));

  expect(result.status).toBe(1);
  expect(result.stderr).toContain('Example budget coverage must exactly match exampleSlugs');
  expect(result.stderr).toContain('Missing: fft-ocean');
});

test('refuses to grade chunks older than the sources they were built from', () => {
  const result = runFixture(writeFixture({ staleChunks: true }));

  expect(result.status).toBe(1);
  expect(result.stderr).toContain('Stale chunks: registry/examples/gradient/renderer.ts');
  expect(result.stderr).toContain('pnpm --filter docs build');
});

test('updates only selected baselines to measured gzip bytes and then passes an ordinary check', () => {
  const fixture = writeFixture({ oversized: true });
  const before = JSON.parse(readFileSync(fixture.budgetsPath, 'utf8'));
  const expected = Object.fromEntries(['gradient', 'fluid'].map((slug) => [
    slug,
    gzipSync(readFileSync(path.join(fixture.chunks, `${slug}.js`))).byteLength,
  ]));

  const update = runFixture(fixture, ['--update=gradient,fluid']);

  expect(update.status).toBe(0);
  expect(update.stdout).toContain('Updated example bundle baselines for gradient, fluid');
  expect(JSON.parse(readFileSync(fixture.budgetsPath, 'utf8'))).toEqual({
    ...before,
    examples: { ...before.examples, ...expected },
  });

  const check = runFixture(fixture);
  expect(check.status).toBe(0);
  expect(check.stdout).toContain(`Example bundle isolation and budgets passed for ${slugs.length} preview routes.`);
});

test.each([
  ['stale chunks', { staleChunks: true }, ['--update=gradient'], 'Stale chunks:'],
  ['foreign source', { foreign: true }, ['--update=gradient'], "contains another example's renderer/WGSL"],
  ['coverage mismatch', { budgetCoverageMismatch: true }, ['--update=gradient'], 'Example budget coverage must exactly match'],
  ['an unselected over-budget route', { oversized: true }, ['--update=fluid'], '/preview/gradient chunks are'],
] as const)('does not write on %s', (_label, options, args, message) => {
  const fixture = writeFixture(options);
  const before = readFileSync(fixture.budgetsPath, 'utf8');

  const result = runFixture(fixture, [...args]);

  expect(result.status).toBe(1);
  expect(result.stderr).toContain(message);
  expect(readFileSync(fixture.budgetsPath, 'utf8')).toBe(before);
});

test.each([
  [['--update=unknown-example'], 'Unknown update slug: unknown-example'],
  [['--update=gradient,gradient'], 'Duplicate update slug: gradient'],
  [['--update'], '--update requires at least one slug'],
  [['--update='], '--update requires at least one slug'],
  [['--update=gradient,,fluid'], 'Missing update slug in --update list'],
  [['--unexpected'], 'Unknown argument: --unexpected'],
] as const)('rejects invalid update input %j without writing', (args, message) => {
  const fixture = writeFixture();
  const before = readFileSync(fixture.budgetsPath, 'utf8');

  const result = runFixture(fixture, [...args]);

  expect(result.status).toBe(1);
  expect(result.stderr).toContain(message);
  expect(readFileSync(fixture.budgetsPath, 'utf8')).toBe(before);
});
