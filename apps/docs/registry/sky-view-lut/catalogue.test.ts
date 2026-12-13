import { describe, expect, test } from 'vitest';

import { getCatalogueItem } from '../../lib/catalogue';

describe('sky-view-lut in the catalogue', () => {
  test('is used by the golden-hour valley, the realistic ocean, the aerial-perspective volume, the froxel fog and the cloud layer, in catalogue order', () => {
    expect(getCatalogueItem('primitive', 'sky-view-lut')?.usedBy).toEqual([
      { kind: 'example', slug: 'golden-hour-valley' },
      { kind: 'example', slug: 'realistic-ocean' },
      { kind: 'primitive', slug: 'aerial-perspective-volume' },
      { kind: 'primitive', slug: 'froxel-volumetric-fog' },
      { kind: 'primitive', slug: 'raymarched-cloud-layer' },
    ]);
  });
});
