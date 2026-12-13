import { describe, expect, test } from 'vitest';

import { getCatalogueItem } from '../../lib/catalogue';

describe('sky-view-lut in the catalogue', () => {
  test('is used by the courtyard, realistic ocean and cloud layer, in catalogue order', () => {
    expect(getCatalogueItem('primitive', 'sky-view-lut')?.usedBy).toEqual([
      { kind: 'example', slug: 'courtyard' },
      { kind: 'example', slug: 'realistic-ocean' },
      { kind: 'primitive', slug: 'raymarched-cloud-layer' },
    ]);
  });
});
