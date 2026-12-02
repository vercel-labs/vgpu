/** Registry record of the realistic ocean example. */
export const meta = {
  name: 'realistic-ocean',
  title: 'Realistic ocean',
  kind: 'example',
  category: 'water',
  uses: ['fft-ocean', 'ocean-foam', 'ocean-shading', 'sky-atmosphere', 'pyramid-bloom'],
  description:
    'Open sea to the horizon under a physically based sky, from the five water items of the registry and a few lines of glue: a static disc of rings around the camera displaced by one FFT field sampled at two scales and rotations (so the 265 m patch does not repeat in view), per-pixel normals filtered over the pixel footprint with the lost slope variance added to the glitter roughness, foam from ocean-foam broken up by the same field at finer scales, sky reflection, sunlight and ambient from sky-atmosphere, an exposure that follows the light of the sun and sky, pyramid bloom and the ACES filmic curve.',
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
      'mesh: ring i of 385 has radius 25 (1.02^i - 1) m around the camera (0 to 50 km), 512 segments; displacement weight 1 - smoothstep(250, 2500, r) for the primary copy and 1 - smoothstep(250 s, 2500 s, r) for the detail copy',
      'surface: d(p) = primary(p) + R^-1 detail(R p), detail = the same field with patch, height and choppy times s = 0.1537, R = rotation by 61.7 degrees',
      'normal: tangents (1, 0, 0) + dD/dx, (0, 0, 1) + dD/dz, each copy differentiated by central differences over max(texel, pixel footprint) metres',
      'roughness: a^2 = 0.18^4 + 0.03 (log2(stepA / texelA) + log2(stepB / texelB)) / 7, each term clamped to 0..1; roughness = sqrt(a)',
      'foam: f = saturate(foam(p) + 0.3 foam(R p)) * smoothstep(0.25, 0.75, 0.5 + 0.12 * 34 (h(p / 27) + h(p / 71))), shown as saturate((f - 0.08) / 0.7); lit by foamColor (ambient + sunLight saturate(0.5 + 0.5 N.L) / pi)',
      'haze: colour = mix(colour, sky(horizon in the view direction), 1 - 2^(-distance / 12000 m))',
      'exposure: 2.8 * E^(-1/3), E = luminance(sunLight * max(sunDirection.y, 0) + pi * ambient)',
      'tone map: ACES fit (Narkowicz 2015) of mix(hdr, bloom * scale, 0.02)',
    ],
    note: 'The water is drawn with reversed z and an infinitely far plane (depth32float, compare greater, cleared to 0); the sky is a full-screen triangle drawn first without depth. Every colour written to the rgba16float target is clamped to 60000. The foam lighting replaces oceanShadingColor\'s Lambert term with a wrapped one (see README).',
  },
  licence: 'MIT',
  provenance: 'Written by the repository agents on 2026-12-02 from the READMEs and exported WGSL of the five items; no other implementation was consulted.',
  // Median of 120 frames of `encode` at 1600 x 900 (`demo/render.ts`), wall-clock from encoding to
  // `gpu.settled()`, Apple M5 Max (Metal), measured 2026-12-02.
  frameMs: 0.902 as number | null,
} as const;
