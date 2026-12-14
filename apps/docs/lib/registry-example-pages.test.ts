import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test, vi } from 'vitest';

import { getCatalogueItem } from './catalogue';
import { catalogueItemHref } from './catalogue-pages';
import { registryExamplePageLoaders } from './registry-example-pages';

vi.mock('server-only', () => ({}));

const docsRoot = path.resolve(import.meta.dirname, '..');

/** The registry examples as the folders say, read from disk rather than from the generated index. */
function registryExamplesOnDisk(): string[] {
  const registry = path.join(docsRoot, 'registry');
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
    expect(existsSync(path.join(docsRoot, 'registry', slug, 'page.tsx')), `registry/${slug}/page.tsx`).toBe(true);
    expect(Object.keys(registryExamplePageLoaders)).toContain(slug);

    const item = getCatalogueItem('example', slug);
    expect(item?.loadPage, `catalogue item ${slug}`).toBe(registryExamplePageLoaders[slug as keyof typeof registryExamplePageLoaders]);
    expect(catalogueItemHref(item!)).toBe(`/examples/${slug}`);
    for (const picture of [item!.preview.card, item!.preview.hero]) {
      expect(existsSync(path.join(docsRoot, 'public', picture!)), `public${picture}`).toBe(true);
    }

    // What the examples gallery lists (`registryExamplesWithPages` in `gallery-items.ts`), and the static
    // params of `/examples/<slug>` and `/preview/examples/<slug>` (`registryExamplePageNames`).
    expect(item!.folder).toBe(`registry/${slug}`);

    // The primitives it uses resolve to primitives with a page, for the detail page's carousel.
    for (const used of item!.uses) {
      const primitive = getCatalogueItem('primitive', used);
      expect(primitive?.loadPage, `${slug} uses ${used}`).toBeDefined();
    }
  });
});
