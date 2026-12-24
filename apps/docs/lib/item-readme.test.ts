import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { splitReadme } from './item-readme';

const registry = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../registry');
const readmes = (folder: string) =>
  readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(path.join(folder, entry.name, 'meta.ts')))
    .map((entry) => [entry.name, path.join(folder, entry.name, 'README.md')] as const)
    .filter(([, file]) => existsSync(file));

describe('splitReadme', () => {
  it('gives each part its place and leaves out what the page shows in another form', () => {
    const readme = splitReadme('A fluid.\n\n## Use\n```sh\n## not a heading\n```\n## Options\n| a |\n## Check\n`pnpm test`\n');

    expect(readme).toEqual({ lead: 'A fluid.', use: '```sh\n## not a heading\n```', options: '| a |' });
  });

  it('refuses a section the page would silently lose', () => {
    expect(() => splitReadme('## Benchmarks\nfast')).toThrow(/"Benchmarks"/u);
  });

  it.each(readmes(registry))('has a place for everything in the README of %s', (_, file) => {
    const readme = splitReadme(readFileSync(file, 'utf8').replace(/^# .*\n/u, ''));

    expect(readme.lead).not.toBe('');
    expect(readme.use).toBeTruthy();
    expect(readme.notes).toBeTruthy();
  });

  it.each(readmes(path.join(registry, 'examples')))('has a place for everything in the README of the example %s', (_, file) => {
    const readme = splitReadme(readFileSync(file, 'utf8').replace(/^# .*\n/u, ''));

    expect(readme.lead).not.toBe('');
    expect(readme.howItWorks).toBeTruthy();
  });
});
