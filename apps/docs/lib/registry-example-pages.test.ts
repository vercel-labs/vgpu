import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test, vi } from 'vitest';

import { getCatalogueItem } from './catalogue';
import { catalogueItemHref } from './catalogue-pages';
import { exampleComponentLoaders } from './example-components';
import { isExampleSlug } from './example-slugs';
import { registryExamplePageLoaders } from './registry-example-pages';

vi.mock('server-only', () => ({}));

const docsRoot = path.resolve(import.meta.dirname, '..');

/** The registry examples as the folders say, read from disk rather than from the generated index. */
function registryExamplesOnDisk(): string[] {
  const registry = path.join(docsRoot, 'registry', 'examples');
  return readdirSync(registry, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(path.join(registry, entry.name, 'meta.ts')))
    .filter((entry) => /\bkind:\s*['"]example['"]/u.test(readFileSync(path.join(registry, entry.name, 'meta.ts'), 'utf8')))
    .map((entry) => entry.name)
    .sort();
}

describe('every registry example on disk opens in the gallery and on its page', () => {
  const slugs = registryExamplesOnDisk();

  test('the registry has examples to check', () => {
    expect(slugs.length).toBeGreaterThan(0);
  });

  test.each(slugs)('%s has a live page, a gallery card and a detail page', (slug) => {
    const downloadable = isExampleSlug(slug);
    const page = downloadable ? 'index.tsx' : 'page.tsx';
    expect(existsSync(path.join(docsRoot, 'registry', 'examples', slug, page))).toBe(true);
    const loaders = downloadable ? exampleComponentLoaders : registryExamplePageLoaders;
    const item = getCatalogueItem('example', slug);
    expect(item?.loadPage).toBeDefined();
    expect(item?.loadPage).toBe(Reflect.get(loaders, slug));
    expect(catalogueItemHref(item!)).toBe(`/examples/${slug}`);
    for (const picture of [item!.preview.card, item!.preview.hero]) {
      expect(existsSync(path.join(docsRoot, 'public', picture!)), `public${picture}`).toBe(true);
    }

    expect(item!.folder).toBe(`registry/examples/${slug}`);
    expect(item!.meta.apiOrder !== undefined).toBe(downloadable);

    // The primitives it uses resolve to primitives with a page, for the detail page's carousel.
    for (const used of item!.uses) {
      const primitive = getCatalogueItem('primitive', used);
      expect(primitive?.loadPage, `${slug} uses ${used}`).toBeDefined();
    }
  });
});
