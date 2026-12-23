import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

/**
 * No page may open with the demos it only links to. A server page ships every client module it can
 * reach, so one import of a page loader table (`primitive-pages.ts`, `registry-example-pages.ts`,
 * `example-components.ts`) from server code adds every shader and model of the registry, megabytes, to
 * the first load of each page that lists the catalogue. Nothing looks broken when it happens: the site
 * just gets slow.
 *
 * The measure is what the built HTML loads: catalogue pages against a docs page, and live previews
 * against the gallery's own preview, which load the same shells. Reads `.next`; run it after `build`.
 */
const docsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const nextDir = process.env.VGPU_NEXT_DIR ? path.resolve(process.env.VGPU_NEXT_DIR) : path.join(docsDir, '.next');
const appDir = path.join(nextDir, 'server', 'app');

/** What a page may load beyond its shell, gzipped: its own controls, not a demo. */
const ALLOWANCE_BYTES = 48 * 1024;

const GROUPS = [
  { shell: 'en/docs.html', pages: ['en/registry.html', 'en/examples.html', 'en/primitives.html'], folders: ['en/examples', 'en/primitives'] },
  { shell: 'preview/gradient.html', pages: [], folders: ['preview/examples', 'preview/primitives'] },
];

const sizes = new Map();
async function gzipBytes(script) {
  if (!sizes.has(script)) sizes.set(script, gzipSync(await readFile(path.join(nextDir, script))).byteLength);
  return sizes.get(script);
}

async function scriptBytes(page) {
  const html = await readFile(path.join(appDir, page), 'utf8');
  const scripts = new Set(Array.from(html.matchAll(/\/_next\/(static\/[\w./~-]+\.js)/gu), (match) => match[1]));
  if (scripts.size === 0) throw new Error(`${page} loads no script: this check no longer reads the build's HTML correctly.`);
  let total = 0;
  for (const script of scripts) total += await gzipBytes(script);
  return total;
}

const failures = [];
for (const { shell, pages, folders } of GROUPS) {
  const limit = (await scriptBytes(shell)) + ALLOWANCE_BYTES;
  const all = [...pages];
  for (const folder of folders) {
    const names = (await readdir(path.join(appDir, folder))).filter((name) => name.endsWith('.html'));
    if (names.length === 0) throw new Error(`${folder} has no built page.`);
    all.push(...names.map((name) => `${folder}/${name}`));
  }
  let largest = 0;
  for (const page of all) {
    const bytes = await scriptBytes(page);
    largest = Math.max(largest, bytes);
    if (bytes > limit) failures.push(`${page} loads ${bytes} B gzip of scripts; its limit is ${limit} B (${shell} + ${ALLOWANCE_BYTES} B).`);
  }
  console.log(`${all.length} pages like ${shell}: at most ${largest} B gzip of scripts (limit ${limit} B)`);
}

if (failures.length > 0) {
  throw new Error(`${failures.length} pages load more than their shell. Does server code import a page loader table?\n${failures.slice(0, 5).join('\n')}`);
}
