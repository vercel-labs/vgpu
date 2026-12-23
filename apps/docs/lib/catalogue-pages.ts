import 'server-only';

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { CatalogueItem, CatalogueItemRef, CatalogueKind } from './catalogue';
import { catalogueItemsOf, getCatalogueItem } from './catalogue';

/**
 * What the item pages (`/examples/<slug>`, `/primitives/<slug>`) read from the catalogue beyond its
 * fields: the address of an item's page, its README and what to look at next. The pages are static
 * (`generateStaticParams`, `dynamicParams = false`), so the files are read once, at build time.
 * `item-files.ts` reads the source.
 */

/** The page of an item. */
export function catalogueItemHref(item: CatalogueItem): string {
  return item.kind === 'primitive' ? `/primitives/${item.slug}` : `/examples/${item.slug}`;
}

/** The catalogue items behind a list of references, in its order; unknown references are dropped. */
export function resolveCatalogueRefs(refs: readonly CatalogueItemRef[]): CatalogueItem[] {
  return refs.flatMap((ref) => getCatalogueItem(ref.kind, ref.slug) ?? []);
}

function folderOf(item: CatalogueItem): string {
  // Read at build time only (the pages are static): keep the bundler from tracing the whole app.
  return path.join(/* turbopackIgnore: true */ process.cwd(), item.folder);
}

/** Other items of a kind, those of the same category first. */
export function moreItems(item: CatalogueItem, kind: CatalogueKind = item.kind) {
  return catalogueItemsOf(kind)
    .filter((other) => other.kind !== item.kind || other.slug !== item.slug)
    .sort((a, b) => Number(b.category === item.category) - Number(a.category === item.category));
}

export function pageCopy(item: CatalogueItem, readme: string | undefined) {
  // Registry READMEs link to sibling folders, not sibling routes (slugs can overlap).
  // Some tables have no blank line before the following paragraph. GFM would
  // otherwise consume that paragraph as a single cell in the final row.
  const markdown = readme
    ?.replace(/^# .*(?:\r?\n|$)/u, '')
    .trim()
    .replace(/^(\|.*\|)\r?\n(?=[A-Za-z])/gmu, '$1\n\n')
    .replace(/\]\((?:\.\.\/){1,2}([a-z0-9-]+)\)/gu, (link, slug) =>
      getCatalogueItem('primitive', slug) ? `](/primitives/${slug})` : link,
    );
  return { title: item.title, markdown };
}

export async function readCatalogueReadme(item: CatalogueItem): Promise<string | undefined> {
  try {
    return await readFile(path.join(folderOf(item), 'README.md'), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}
