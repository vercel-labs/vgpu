import { describe, expect, test } from 'vitest';

import { getCatalogueItem } from '../../lib/catalogue';

describe('sky-view-lut in the catalogue', () => {
  test('lists every item that uses it, in catalogue order', () => {
    expect(getCatalogueItem('primitive', 'sky-view-lut')?.usedBy).toEqual([
      { kind: 'example', slug: 'after-rain' },
      { kind: 'example', slug: 'ashfall' },
      { kind: 'example', slug: 'city-at-dusk' },
      { kind: 'example', slug: 'courtyard' },
      { kind: 'example', slug: 'distance-field-garden' },
      { kind: 'example', slug: 'eroded-island' },
      { kind: 'example', slug: 'evening-gust' },
      { kind: 'example', slug: 'golden-hour-valley' },
      { kind: 'example', slug: 'night-street' },
      { kind: 'example', slug: 'realistic-ocean' },
      { kind: 'example', slug: 'rocky-coast' },
      { kind: 'example', slug: 'undertow' },
      { kind: 'example', slug: 'wind-meadow' },
      { kind: 'primitive', slug: 'adaptive-cloud-layer' },
      { kind: 'primitive', slug: 'aerial-perspective-volume' },
      { kind: 'primitive', slug: 'froxel-volumetric-fog' },
      { kind: 'primitive', slug: 'raymarched-cloud-layer' },
    ]);
  });
});
