import type { ExampleItemMeta } from '../../../lib/item-meta';

/** Registry record of the realistic ocean example. */
export const meta = {
  slug: 'realistic-ocean',
  title: 'Realistic ocean',
  kind: 'example',
  category: 'water',
  uses: ['fft-ocean', 'jacobian-foam', 'microfacet-water', 'sky-view-lut', 'raymarched-cloud-layer', 'pyramid-bloom'],
  description:
    'Open sea to the horizon at golden hour under ray-marched cumulus (raymarched-cloud-layer), from the water items of the registry and the glue they lack: three fft-ocean cascades (1000, 120 and 15 m) plus a micro octave of the smallest field for centimetre ripples, the small ones faded slowly (4 to 32 texels) so the sun keeps its sparkle far out, the slope variance they no longer draw widening the glitter (fftOceanCascadesLostVariance, microfacetWaterFilteredRoughness) and a sky reflection from an early-faded mean normal blurred by what it leaves out, a turquoise subsurface glow through backlit sharp crests, jacobian-foam whitecaps worn into wind-stretched lace with a bubble halo, high thin clouds in the sky (behind the cumulus) and its reflection, horizon haze, an exposure that follows the light of the sun and sky, pyramid bloom, a colour grade and Hill\'s ACES fit.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'realistic-ocean.wgsl',
    passes: ['passes/sky.wgsl', 'passes/water.wgsl', 'passes/tonemap.wgsl'],
    typescript: 'realistic-ocean.ts',
    demo: ['demo/render.ts'],
    // The live page (`/examples/realistic-ocean`, mounted at `/preview/examples/realistic-ocean`).
    page: ['page.tsx', 'demo/live.ts'],
    tests: ['realistic-ocean.test.ts', 'gpu.test.ts'],
  },
  derivation: {
    // Glue only: every equation of the items stays in the items. World y up, metres, rest level y = 0.
    equations: [
      'mesh: ring i of 385 has radius 25 (1.02^i - 1) m around the camera (0 to 50 km), 512 segments; displaced by cascades 0 and 1 with weights fftOceanCascadesFadeRange(sea, cell, 2, 6), cell = 0.02 (r + 25) m',
      'sea: createFftOceanCascades patchSizes [1000, 120, 15], wind 12 m/s, smallWaveCutoff 0.02 m, height 34, choppy 16',
      'normal: fftOceanCascadesSample with weights gain * fade, gain (1, 1, 1.5), fade = (R(m, 2, 6).x, R(a, 4, 32).y, R(m, 4, 32).z), R = fftOceanCascadesFadeRange (footprint, start and end in texels), a = sqrt of the pixel area on the water, m = sqrt(a * long axis); plus a micro octave: field 2 at 0.19 of its size (height and choppy too), turned 51 degrees, faded by R(m, 4, 32) of its own texels, its slope added',
      'roughness: microfacetWaterFilteredRoughness(0.22, fftOceanCascadesLostVariance(gain^2 s, fade) + micro gain^2 (1 - fadeMicro^2) s_2), s = fftOceanCascadesSlopeVariance(sea, { height: 34 }) (0.004315, 0.006575, 0.008201 at the default wind), computed again when set changes the wind',
      'sky reflection: a second normal with the small fields faded by R(a, 1, 3).y, R(m, 1, 3).z (the micro slope scaled by the ratio of its fades); the Fresnel-weighted sky averaged over 4 facets tilted by sqrt of what that normal leaves out, each weighted by max(N.V, 0) + 0.001',
      'glow: (1 - F(N.V)) (0.06, 0.42, 0.36) 0.5 sunLight back^4 smooth(y / 0.9) saturate(5 (1.02 - J)) (1 - smoothstep(0.06, 0.25, V.y)) saturate(1.5 N.V) (1 - smoothstep(0.15, 0.6, L.y)) (1 - smoothstep(150, 600, d)), back = horizontal V . -L',
      'foam: density = max(jacobian-foam map (threshold 0.96, softness 0.06, 1024 texels, lifetime 5 s), saturate((0.9 - J01) / 0.14)); shown = smoothstep(need -+ 0.09, density), need = mix(1.15, 0.3, Worley/value-noise structure of 0.8 m cells stretched 1.8 along the wind), with footprint sqrt(a * m): a coarser lace of 3.2 m cells (opacity 0.35 to 0.6) once a pixel covers 0.4 fine cell, the mean once it covers 0.4 coarse cell; times min(1, 6 m / max(long axis, across * distance / eye height)) (a whitecap fills at most 6 m of a grazing pixel); bubbles (0.02, 0.07, 0.065) added to the scatter colour around it',
      'cumulus: createRaymarchedCloudLayer(sky, coverage 0.5, seed 3, renderScale 2), encoded after sky.encode with the scene camera (same rays, fov 40); sky pixel = raymarchedCloudLayerOver(cloud, atmosphere + thin clouds + disc (1 - 0.5 thin) raymarchedCloudLayerDiscVisibility(cloud)), cloud sampled at the pixel uv',
      'thin clouds: plane at 7 km, 5 octaves of value noise stretched 9000 x 2200 m, octaves finer than the pixel (or the reflection cone) replaced by their mean; Henyey-Greenstein g = 0.75',
      'haze: colour = mix(colour, sky(horizon in the view direction), 1 - 2^(-distance / 2500 m))',
      'exposure: 3 * E^(-1/3), E = luminance(sunLight * max(sunDirection.y, 0) + pi * ambient)',
      'tone map: mix(hdr, bloom * scale, 0.025) * (1.02, 1, 0.98), luminance L above 1.2 compressed to 1.2 (1 + ln(L / 1.2)), saturation 1.25 below a luminance of 0.6 (1 above 3), vignette 0.35, ACES fit (Hill 2016)',
    ],
    note: 'The water is drawn with reversed z and an infinitely far plane (depth32float, compare greater, cleared to 0); the sky is a full-screen triangle drawn first without depth. Every colour written to the rgba16float target is clamped to 60000. microfacet-water draws the reflection, glitter and body with crestStrength 0; the glow, foam lighting (wrapped sun) and bubbles are the glue\'s. sky-view-lut uses half the default Mie scattering and absorption.',
  },
  licence: 'MIT',
  provenance: 'Written by the repository agents on 2026-12-02 from the READMEs and exported WGSL of the five items, the cumulus added on 2026-12-03 from the README of raymarched-cloud-layer; no other implementation was consulted. The glow lobe follows the idea of Barre-Brisebois and Bouchard (GDC 2011), the cell noise Worley (1996), the curve S. Hill\'s ACES fit (2016).',
  // Median of 120 frames of `encode` at 1600 x 900 (`demo/render.ts`), wall-clock from encoding to
  // `gpu.settled()`, Apple M5 Max (Metal), measured 2026-12-03: four runs of 4.4 to 5.6 ms, of which the
  // cumulus march is about 3.2 ms (1.7 ms without it; 3.0 to 4.0 ms with renderScale 3).
  frameMs: 4.9 as number | null,
  // The preview (`render-thumbnail.ts`) is the hero view after 6 simulated seconds: the foam needs 360 frames of history.
  thumb: { warmupFrames: 360 },
} as const satisfies ExampleItemMeta;
