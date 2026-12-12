import { describe, expect, test } from 'vitest';

import { getCatalogueItem } from '../../lib/catalogue';

describe('sky-view-lut in the catalogue', () => {
  test('is used by both scenes and both cloud layers, in catalogue order', () => {
    expect(getCatalogueItem('primitive', 'sky-view-lut')?.usedBy).toEqual([
      { kind: 'example', slug: 'after-rain' },
      { kind: 'example', slug: 'realistic-ocean' },
      { kind: 'primitive', slug: 'adaptive-cloud-layer' },
      { kind: 'primitive', slug: 'raymarched-cloud-layer' },
    ]);
  });
});
