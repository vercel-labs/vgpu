import { describe, expect, test } from 'vitest';

import { catalogue, catalogueItemsOf, getCatalogueItem } from './catalogue';
import { exampleComponentLoaders } from './example-components';
import { exampleSlugs } from './example-slugs';
import { examplesMetadata } from './examples-metadata';
import { itemCategories } from './item-meta';
import { retiredExamples } from './retired-examples.mjs';
import { primitivePageLoaders } from './primitive-pages';
import { registryExamplePageLoaders } from './registry-example-pages';
import { registryExampleSlugs, registryPrimitiveSlugs } from './registry-slugs';

describe('catalogue', () => {
  test('lists each example once and preserves download ordering before the other scenes', () => {
    const active = exampleSlugs.filter((slug) => !Object.hasOwn(retiredExamples, slug));
    expect(registryExampleSlugs.slice(0, active.length)).toEqual(active);
    expect(catalogue.map(({ kind, slug }) => `${kind}:${slug}`)).toEqual([
      ...registryExampleSlugs.map((slug) => `example:${slug}`),
      ...registryPrimitiveSlugs.map((slug) => `primitive:${slug}`),
    ]);
    expect(catalogueItemsOf('example')).toHaveLength(registryExampleSlugs.length);
    expect(catalogueItemsOf('primitive')).toHaveLength(registryPrimitiveSlugs.length);
  });

  test('slugs are unique within a kind, and a slug may name an example and a primitive', () => {
    for (const kind of ['example', 'primitive'] as const) {
      const slugs = catalogueItemsOf(kind).map((item) => item.slug);
      expect(new Set(slugs).size, kind).toBe(slugs.length);
    }
    expect(getCatalogueItem('example', 'fft-ocean')?.title).toBe('Particles ocean');
    expect(getCatalogueItem('primitive', 'fft-ocean')?.title).toBe('FFT ocean');
    expect(getCatalogueItem('primitive', 'gradient')).toBeUndefined();
  });

  test('a gallery example keeps its metadata, preview and folder, has a page loader, and uses no primitive', () => {
    for (const meta of examplesMetadata) {
      if (Object.hasOwn(retiredExamples, meta.slug)) continue;
      const item = getCatalogueItem('example', meta.slug);
      expect(item, meta.slug).toMatchObject({
        kind: 'example',
        title: meta.title,
        description: meta.description,
        category: undefined,
        folder: `registry/examples/${meta.slug}`,
        preview: { card: meta.thumbnail, hero: meta.hero },
        uses: [],
      });
      expect(exampleComponentLoaders[meta.slug], meta.slug).toBeTypeOf('function');
      expect(item?.meta).toMatchObject({ slug: meta.slug, files: meta.files, tags: meta.tags });
    }
  });

  test('a primitive has its category, its registry preview and its page loader', () => {
    for (const slug of registryPrimitiveSlugs) {
      const item = getCatalogueItem('primitive', slug);
      expect(item, slug).toMatchObject({
        kind: 'primitive',
        folder: `registry/${slug}`,
        preview: { card: `/registry/${slug}.card.png`, hero: undefined },
      });
      expect(itemCategories).toContain(item?.category);
      expect(primitivePageLoaders[slug], slug).toBeTypeOf('function');
    }
  });

  test('the registry example has a card and a hero, its declared primitives, and its live page', () => {
    const ocean = getCatalogueItem('example', 'realistic-ocean');
    expect(ocean).toMatchObject({
      category: 'water',
      folder: 'registry/examples/realistic-ocean',
      preview: { card: '/registry/realistic-ocean.card.png', hero: '/registry/realistic-ocean.hero.png' },
      uses: ['fft-ocean', 'jacobian-foam', 'microfacet-water', 'sky-view-lut', 'raymarched-cloud-layer', 'pyramid-bloom'],
    });
    expect(registryExamplePageLoaders['realistic-ocean']).toBeTypeOf('function');
  });

  test('"used by" is the exact inverse of "uses"', () => {
    const fromUses = new Set<string>();
    for (const item of catalogue) {
      for (const slug of item.uses) fromUses.add(`${slug}<-${item.kind}:${item.slug}`);
    }
    const fromUsedBy = new Set<string>();
    for (const item of catalogue) {
      if (item.usedBy.length > 0) expect(item.kind, item.slug).toBe('primitive');
      for (const user of item.usedBy) fromUsedBy.add(`${item.slug}<-${user.kind}:${user.slug}`);
    }
    expect(fromUsedBy).toEqual(fromUses);
    expect(getCatalogueItem('primitive', 'sky-view-lut')?.usedBy).toEqual(
      expect.arrayContaining([
        { kind: 'example', slug: 'realistic-ocean' },
        { kind: 'primitive', slug: 'raymarched-cloud-layer' },
      ]),
    );
  });
});
