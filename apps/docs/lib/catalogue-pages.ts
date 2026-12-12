import 'server-only';

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { CatalogueItem, CatalogueItemRef } from './catalogue';
import { catalogueItemsOf, getCatalogueItem } from './catalogue';
import type { ItemFileRoles } from './item-meta';

/**
 * What the item pages (`/examples/<slug>`, `/primitives/<slug>`) read from the catalogue beyond its
 * fields: the address of an item's page, the files a primitive installs and its README. The pages are
 * static (`generateStaticParams`, `dynamicParams = false`), so the files are read once, at build time.
 */

/** The page of an item, or undefined while it has none. */
export function catalogueItemHref(item: CatalogueItem): string | undefined {
  if (!item.loadPage) return undefined;
  return item.kind === 'primitive' ? `/primitives/${item.slug}` : `/examples/${item.slug}`;
}

/** The catalogue items behind a list of references, in its order; unknown references are dropped. */
export function resolveCatalogueRefs(refs: readonly CatalogueItemRef[]): CatalogueItem[] {
  return refs.flatMap((ref) => getCatalogueItem(ref.kind, ref.slug) ?? []);
}

/** The installed files of a registry item, by role order: `wgsl`, `passes`, `typescript`. */
export function installedFilesOf(files: ItemFileRoles): string[] {
  return [files.wgsl, ...(files.passes ?? []), ...(files.typescript ? [files.typescript] : [])];
}

function folderOf(item: CatalogueItem): string {
  // Read at build time only (the pages are static): keep the bundler from tracing the whole app.
  return path.join(/* turbopackIgnore: true */ process.cwd(), item.folder);
}

function languageOf(file: string): string {
  if (file.endsWith('.wgsl')) return 'wgsl';
  if (file.endsWith('.tsx')) return 'tsx';
  return 'typescript';
}

export interface CatalogueSourceFile {
  readonly name: string;
  readonly lang: string;
  readonly code: string;
}

/** A registry item: its files are listed by role. Gallery examples list theirs in order instead. */
export type RegistryCatalogueItem = CatalogueItem & { readonly meta: { readonly files: ItemFileRoles } };

export function isRegistryCatalogueItem(item: CatalogueItem): item is RegistryCatalogueItem {
  return !Array.isArray(item.meta.files);
}

/** The source of the files a registry item installs, for the example page's source viewer. */
export async function readRegistrySources(item: RegistryCatalogueItem): Promise<CatalogueSourceFile[]> {
  const folder = folderOf(item);
  return Promise.all(
    installedFilesOf(item.meta.files).map(async (name) => ({
      name,
      lang: languageOf(name),
      code: await readFile(path.join(folder, name), 'utf8'),
    })),
  );
}

export function moreItems(item: CatalogueItem) {
  return catalogueItemsOf(item.kind)
    .filter((other) => other.loadPage && other.slug !== item.slug)
    .sort((a, b) => Number(b.category === item.category) - Number(a.category === item.category));
}

export function pageCopy(item: CatalogueItem, readme: string | undefined) {
  const heading = /^# (.+)(?:\r?\n|$)/u.exec(readme ?? '');
  // Registry READMEs link to sibling folders, not sibling routes (slugs can overlap).
  // Some tables have no blank line before the following paragraph. GFM would
  // otherwise consume that paragraph as a single cell in the final row.
  const markdown = readme
    ?.slice(heading?.[0].length ?? 0)
    .trim()
    .replace(/^(\|.*\|)\r?\n(?=[A-Za-z])/gmu, '$1\n\n')
    .replace(/\]\(\.\.\/([a-z0-9-]+)\)/gu, (link, slug) =>
      getCatalogueItem('primitive', slug) ? `](/primitives/${slug})` : link,
    );
  return { title: heading?.[1].trim() ?? item.title, markdown };
}

export async function readCatalogueReadme(item: CatalogueItem): Promise<string | undefined> {
  try {
    return await readFile(path.join(folderOf(item), 'README.md'), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}
