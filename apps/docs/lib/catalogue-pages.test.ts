import { expect, test, vi } from 'vitest';
import { catalogueItemsOf, getCatalogueItem } from './catalogue';
import { installedFilesOf, moreItems, pageCopy } from './catalogue-pages';

vi.mock('server-only', () => ({}));

test('recommendations keep catalogue order within each group and exclude the current page', () => {
  for (const kind of ['example', 'primitive'] as const) {
    const pages = catalogueItemsOf(kind).filter((item) => item.loadPage);
    for (const item of pages) {
      const rest = pages.filter((other) => other !== item);
      expect(moreItems(item)).toEqual([
        ...rest.filter((other) => other.category === item.category),
        ...rest.filter((other) => other.category !== item.category),
      ]);
    }
  }
});

test('the catalogue supplies the display title and links to primitives even when a gallery slug collides', () => {
  const item = getCatalogueItem('example', 'realistic-ocean')!;
  expect(pageCopy(item, '# Sea\n\nSee [waves](../fft-ocean).')).toEqual({
    title: 'Realistic ocean',
    markdown: 'See [waves](/primitives/fft-ocean).',
  });
  expect(pageCopy(item, undefined)).toEqual({ title: item.title, markdown: undefined });
});

test('a paragraph directly following a registry table stays outside the table', () => {
  const item = getCatalogueItem('primitive', 'fft-ocean')!;
  const table = '| Name | Default |\n| --- | --- |\n| wind | 12 |';
  expect(pageCopy(item, `${table}\nAll options`).markdown).toBe(`${table}\n\nAll options`);
});

test('scenes composed from existing shaders show their TypeScript entry without a missing shader path', () => {
  expect(installedFilesOf({ typescript: 'scene.ts' })).toEqual(['scene.ts']);
});
