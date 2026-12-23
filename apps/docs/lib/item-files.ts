import 'server-only';

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { CatalogueItem, CatalogueKind } from './catalogue';
import { getExample } from './examples-registry';
import { readRegistryArtifact } from './registry-api/store';
import { readSiteData } from './registry-site';

/**
 * The files of an item in the three forms its page offers: to read (the Source tab), to download (the
 * ZIP, which is what `vgpu registry pull` writes) and to open in v0. All of them are read at build time.
 */
export interface ItemFile {
  readonly name: string;
  readonly lang: string;
  readonly code: string;
}

interface RegistryEntry {
  readonly id: string;
  readonly kind: CatalogueKind;
  readonly slug: string;
  readonly uses: readonly string[];
  readonly canPull: boolean;
}

interface ManifestFile {
  readonly path: string;
  readonly role: string;
}

const decoder = new TextDecoder();
const readJson = async (artifact: string) => JSON.parse(decoder.decode(await readRegistryArtifact(artifact)));

const LANGUAGES: Readonly<Record<string, string>> = {
  '.ts': 'typescript',
  '.tsx': 'tsx',
  '.mjs': 'javascript',
  '.js': 'javascript',
  '.wgsl': 'wgsl',
};

/** The language of a source file, or undefined for data such as a model. */
function languageOf(name: string): string | undefined {
  return LANGUAGES[path.extname(name)];
}

let index: Promise<readonly RegistryEntry[]> | undefined;
export async function registryEntry(kind: CatalogueKind, slug: string): Promise<RegistryEntry> {
  index ??= readJson('index.json').then(({ items }) => items);
  const entry = (await index).find((candidate) => candidate.kind === kind && candidate.slug === slug);
  if (!entry) throw new Error(`The registry index has no ${kind}:${slug}. Run pnpm registry-api:generate.`);
  return entry;
}

async function manifestFiles(kind: CatalogueKind, slug: string): Promise<readonly ManifestFile[]> {
  return (await readJson(`${kind}/${slug}/manifest.json`)).files;
}

const readDocsFile = (file: string) => readFile(path.join(/* turbopackIgnore: true */ process.cwd(), file), 'utf8');

/**
 * The source files a reader explores: what the item publishes and, for an example, the page that runs it,
 * since "How it works" explains both. Data files stay out; they are not something to read.
 */
export async function readItemSources(item: CatalogueItem): Promise<ItemFile[]> {
  const { kind, slug } = item;
  const example = kind === 'example' ? getExample(slug) : undefined;
  if (example) return [...example.sources];
  const published = (await manifestFiles(kind, slug)).filter(({ role }) => role !== 'readme' && role !== 'notice');
  const folder = `${item.folder}/`;
  const page = (await readSiteData(kind, slug))?.page?.files.filter((file) => file.startsWith(folder)) ?? [];
  const names = new Set([...published.map((file) => file.path), ...page.map((file) => file.slice(folder.length))]);
  return Promise.all(
    [...names].flatMap((name) => {
      const lang = languageOf(name);
      return lang ? [readDocsFile(`${folder}${name}`).then((code) => ({ name, lang, code }))] : [];
    }),
  );
}

/** Everything `vgpu registry pull` writes for an item, at the paths it writes them to. */
export async function readPullTree(kind: CatalogueKind, slug: string): Promise<{ name: string; content: Uint8Array }[]> {
  const files: { name: string; content: Uint8Array }[] = [];
  const seen = new Set<string>();
  const add = async (entry: RegistryEntry) => {
    if (seen.has(entry.id)) return;
    seen.add(entry.id);
    const base = `${entry.kind}/${entry.slug}`;
    const folder = entry.kind === 'example' ? `examples/${entry.slug}` : entry.slug;
    for (const { path: name } of await manifestFiles(entry.kind, entry.slug)) {
      files.push({ name: `${folder}/${name}`, content: await readRegistryArtifact(`${base}/files/${name}.raw`) });
    }
    for (const id of entry.uses) {
      const [usedKind, usedSlug] = id.split(':') as [CatalogueKind, string];
      await add(await registryEntry(usedKind, usedSlug));
    }
  };
  await add(await registryEntry(kind, slug));
  return files;
}

/** The files behind an example's live page, for v0. Undefined when the page is too large to send there. */
export async function readPageFiles(slug: string): Promise<{ files: { path: string; content: string }[]; packages: readonly string[] } | undefined> {
  const page = (await readSiteData('example', slug))?.page;
  if (!page) return undefined;
  const files = await Promise.all(page.files.map(async (file) => ({ path: file, content: await readDocsFile(file) })));
  const bytes = files.reduce((total, { content }) => total + Buffer.byteLength(content), 0);
  return bytes > V0_LIMIT_BYTES ? undefined : { files, packages: page.packages };
}

/** Scenes over this carry a whole model as text, which is no starting point for a chat. */
const V0_LIMIT_BYTES = 1024 * 1024;
