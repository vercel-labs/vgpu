import { describe, expect, test } from 'vitest';

import { getCatalogueItem } from '../../lib/catalogue';

describe('sky-view-lut in the catalogue', () => {
  test('lists the garden, ocean and atmosphere consumers in catalogue order', () => {
    expect(getCatalogueItem('primitive', 'sky-view-lut')?.usedBy).toEqual([
      { kind: 'example', slug: 'distance-field-garden' },
      { kind: 'example', slug: 'realistic-ocean' },
      { kind: 'primitive', slug: 'aerial-perspective-volume' },
      { kind: 'primitive', slug: 'froxel-volumetric-fog' },
      { kind: 'primitive', slug: 'raymarched-cloud-layer' },
    ]);
  });
});
