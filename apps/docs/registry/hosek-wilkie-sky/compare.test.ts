/**
 * The scale of the picture (`demo/compare-view.ts`): `HOSEK_TO_SKY_VIEW_LUT` is the ratio of the two
 * skies' zenith luminance with the sun 20 degrees high, from both items' CPU references. No GPU.
 */
import { describe, expect, it } from 'vitest';

import { referenceSky, skyLuminance } from '../sky-view-lut/reference';
import { HOSEK_TO_SKY_VIEW_LUT, sunDirection } from './demo/compare-view';
import { hosekWilkieSkyRadianceCpu, hosekWilkieSkyState } from './hosek-wilkie-sky';

const luminance = (c: readonly number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;

describe('the scale of the comparison picture', () => {
  it('matches the zeniths of the two skies at a 20 degree sun to 1%', () => {
    const sun = sunDirection(20);
    const reference = luminance(skyLuminance(referenceSky({ sunDirection: sun }), [0, 1, 0]));
    const hosek = luminance(hosekWilkieSkyRadianceCpu(hosekWilkieSkyState({ sunDirection: sun }), [0, 1, 0]));
    expect(Math.abs(HOSEK_TO_SKY_VIEW_LUT / (reference / hosek) - 1)).toBeLessThan(0.01);
  });
});
