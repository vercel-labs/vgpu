import { describe, expect, test } from 'vitest';

import { getCatalogueItem } from '../../lib/catalogue';

describe('realistic-ocean in the catalogue', () => {
  test('has a card and a hero, its declared primitives, and no page yet', () => {
    const ocean = getCatalogueItem('example', 'realistic-ocean');
    expect(ocean).toMatchObject({
      category: 'water',
      folder: 'registry/realistic-ocean',
      preview: { card: '/registry/realistic-ocean.card.png', hero: '/registry/realistic-ocean.hero.png' },
      uses: ['fft-ocean', 'jacobian-foam', 'microfacet-water', 'sky-view-lut', 'raymarched-cloud-layer', 'pyramid-bloom'],
    });
    expect(ocean?.loadPage).toBeUndefined();
  });
});
