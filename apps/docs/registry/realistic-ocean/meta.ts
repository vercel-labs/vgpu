/** Registry record of the realistic ocean example. */
export const meta = {
  name: 'realistic-ocean',
  title: 'Realistic ocean',
  kind: 'example',
  category: 'water',
  uses: ['fft-ocean', 'ocean-foam', 'ocean-shading', 'sky-atmosphere', 'pyramid-bloom'],
  description:
    'Open sea to the horizon at golden hour, from the five water items of the registry and the glue they lack: three fft-ocean cascades (1000, 120 and 15 m) plus a micro octave of the smallest field for centimetre ripples, each faded by the pixel footprint with the slope variance it no longer draws added to the GGX roughness, a turquoise subsurface glow through backlit sharp crests, ocean-foam whitecaps worn into wind-stretched lace with a bubble halo, high thin clouds in the sky and its reflection, horizon haze, an exposure that follows the light of the sun and sky, pyramid bloom, a colour grade and Hill\'s ACES fit.',
  files: {
    wgsl: 'realistic-ocean.wgsl',
    passes: ['passes/sky.wgsl', 'passes/water.wgsl', 'passes/tonemap.wgsl'],
    typescript: 'realistic-ocean.ts',
    demo: ['demo/render.ts'],
    tests: ['realistic-ocean.test.ts', 'gpu.test.ts'],
  },
  derivation: {
    // Glue only: every equation of the items stays in the items. World y up, metres, rest level y = 0.
    equations: [
      'mesh: ring i of 385 has radius 25 (1.02^i - 1) m around the camera (0 to 50 km), 512 segments; displaced by cascades 0 and 1 with weights fftOceanCascadesFade(sea, cell / 2), cell = 0.02 (r + 25) m',
      'sea: createFftOceanCascades patchSizes [1000, 120, 15], wind 12 m/s, smallWaveCutoff 0.02 m, height 34, choppy 16',
      'normal: fftOceanCascadesSample with weights gain * fade, gain (1, 1, 1.5), fade = (F(0.5 m).x, F(a).y, F(m).z), F = fftOceanCascadesFade, a = sqrt of the pixel area on the water, m = sqrt(a * long axis); plus a micro octave: field 2 at 0.19 of its size (height and choppy too), turned 51 degrees, faded by its own texels at m, its slope added',
      'roughness: alpha^2 = 0.22^4 + 2 sum_i gain_i^2 (1 - fade_i^2) s_i, s = (0.0038, 0.0060, 0.0065) per-axis slope variance measured on the field (the micro octave counts with s_2); roughness = sqrt(alpha)',
      'glow: (1 - F(N.V)) (0.06, 0.42, 0.36) 0.5 sunLight back^4 smooth(y / 0.9) (0.15 + 0.85 saturate(5 (1.02 - J))) saturate(1.5 N.V) (1 - smoothstep(0.15, 0.6, L.y)) (1 - smoothstep(150, 600, d)), back = horizontal V . -L',
      'foam: density = max(ocean-foam map (threshold 0.96, softness 0.06, 1024 texels, lifetime 5 s), saturate((0.9 - J01) / 0.14)); shown = smoothstep(need -+ 0.09, density), need = mix(1.15, 0.3, Worley/value-noise structure of 0.8 m cells stretched 1.8 along the wind), mean coverage once a pixel covers 0.4 cell; bubbles (0.02, 0.07, 0.065) added to the scatter colour around it',
      'clouds: plane at 7 km, 5 octaves of value noise stretched 9000 x 2200 m, octaves finer than the pixel (or the reflection cone) replaced by their mean; Henyey-Greenstein g = 0.75',
      'haze: colour = mix(colour, sky(horizon in the view direction), 1 - 2^(-distance / 2500 m))',
      'exposure: 3 * E^(-1/3), E = luminance(sunLight * max(sunDirection.y, 0) + pi * ambient)',
      'tone map: mix(hdr, bloom * scale, 0.025) * (1.02, 1, 0.98), saturation 1.25 below a luminance of 0.6 (1 above 3), vignette 0.35, ACES fit (Hill 2016)',
    ],
    note: 'The water is drawn with reversed z and an infinitely far plane (depth32float, compare greater, cleared to 0); the sky is a full-screen triangle drawn first without depth. Every colour written to the rgba16float target is clamped to 60000. ocean-shading draws the reflection, glitter and body with crestStrength 0; the glow, foam lighting (wrapped sun) and bubbles are the glue\'s. sky-atmosphere uses half the default Mie scattering and absorption.',
  },
  licence: 'MIT',
  provenance: 'Written by the repository agents on 2026-12-02 from the READMEs and exported WGSL of the five items; no other implementation was consulted. The glow lobe follows the idea of Barre-Brisebois and Bouchard (GDC 2011), the cell noise Worley (1996), the curve S. Hill\'s ACES fit (2016).',
  // Median of 120 frames of `encode` at 1600 x 900 (`demo/render.ts`), wall-clock from encoding to
  // `gpu.settled()`, Apple M5 Max (Metal), measured 2026-12-02.
  frameMs: 1.24 as number | null,
} as const;
