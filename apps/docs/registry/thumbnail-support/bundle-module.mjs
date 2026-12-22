/**
 * Loads a TypeScript module that imports `.wgsl` files, in Node: bundles it with esbuild and the
 * repository's WGSL transform (the one the docs app uses), then imports the result from
 * `node_modules/.cache/<name>`. `vgpu` stays external. Used by the `demo/render.ts` scripts, which
 * run under plain Node and so cannot import `.wgsl` themselves.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { docsWgslPlugin } from '../../scripts/esbuild-wgsl-plugin.mjs';

const repositoryRoot = fileURLToPath(new URL('../../../../', import.meta.url));

/**
 * @param {URL | string} entry The module to load: a file URL or an absolute path.
 * @param {string} name A folder under `node_modules/.cache` for the temporary bundle.
 * @returns {Promise<unknown>} The module's namespace; cast it to `typeof import('<entry>')`.
 */
export async function importBundled(entry, name) {
  const entryPoint = entry instanceof URL ? fileURLToPath(entry) : entry;
  const result = await build({
    entryPoints: [entryPoint],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    external: ['vgpu', 'vgpu/*'],
    plugins: [docsWgslPlugin()],
    logLevel: 'error',
  });
  const cache = path.join(repositoryRoot, 'node_modules', '.cache', name);
  mkdirSync(cache, { recursive: true });
  const file = path.join(cache, `${path.basename(entryPoint, '.ts')}-${process.pid}.mjs`);
  writeFileSync(file, result.outputFiles[0].text);
  try {
    return await import(pathToFileURL(file).href);
  } finally {
    rmSync(file, { force: true });
  }
}
