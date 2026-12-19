import type { PrimitiveItemMeta } from '../../lib/item-meta';

/** Registry record of the sky-view LUT atmosphere primitive. */
export const meta = {
  slug: 'sky-view-lut',
  title: 'Sky-view LUT atmosphere',
  kind: 'primitive',
  category: 'sky',
  description:
    'A physically based clear sky for an observer near the ground: the colour of the sky in any direction, the sun disc, the sunlight that reaches the observer, a cheap sky ambient and a not-physical blend of a distant surface into the sky above the horizon, for any sun direction from day to twilight. WGSL functions that read three lookup tables with no bindings, internal render and compute passes that bake the tables, and TypeScript that creates them and encodes only the passes that are out of date into the experience\'s own frame.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'sky-view-lut.wgsl',
    passes: ['passes/transmittance-lut.wgsl', 'passes/multiscatter-lut.wgsl', 'passes/sky-view-lut.wgsl'],
    typescript: 'sky-view-lut.ts',
    demo: ['demo/sky.wgsl', 'demo/render.ts'],
    // The page (`/preview/primitives/sky-view-lut`) and the card draw the same view.
    page: ['page.tsx', 'demo/sky-view.ts', 'demo/picture.ts', 'demo/sky.wgsl'],
    tests: ['sky-view-lut.test.ts', 'gpu.test.ts', 'reference.ts', 'sample-probe.wgsl'],
  },
  sources: [
    {
      title: 'A Scalable and Production Ready Sky and Atmosphere Rendering Technique',
      authors: ['Sebastien Hillaire'],
      year: 2020,
      venue: 'EGSR 2020 (Computer Graphics Forum)',
      url: 'https://sebh.github.io/publications/egsr2020.pdf',
    },
  ],
  derivation: {
    // Extracted from this repository's own example, not written from the paper alone. Kilometres, planet
    // centre at the origin, observer at (0, groundRadius + altitude / 1000, 0); the caller works in metres, y up.
    extractedFrom: 'apps/docs/registry/examples/atmosphere',
    equations: [
      'at h km above the ground: rayleigh = sR exp(-h / HR); mie = sM exp(-h / HM); ozone = aO max(0, 1 - |h - centre| / width); scattering = rayleigh + mie; extinction = scattering + aM exp(-h / HM) + ozone',
      'phases, c = dot(dir, sunDir): Rayleigh 3 / (16 pi) (1 + c^2); Cornette-Shanks Mie 3 / (8 pi) (1 - g^2)(1 + c^2) / ((2 + g^2)(1 + g^2 - 2 g c)^1.5); isotropic 1 / (4 pi)',
      'transmittance T(r, mu) = exp(-integral of extinction from height r along zenith cosine mu to the top), 40 midpoint steps; looked up by u = (d - dMin) / (dMax - dMin), v = rho / H',
      'integrator I(origin, dir, sunDir, N, phases, ground, multi): N steps at t = (i + 0.3) dt; S = E (shadow T phaseTerm + multi Psi scattering); L += throughput (S - S stepT) / extinction; F likewise with scattering; throughput *= stepT; ground bounce E T throughput max(muS, 0) albedo / pi',
      'multi-scatter Psi(r, muS) = Lsum / max(1e-4, 1 - Fsum): 64 directions, 20 steps, sun illuminance 1 (a property of the medium only), a geometric series of scattering orders',
      'sky view: 192 x 108 table of I(observer, dir, sunDir, 30, phases, no ground, multi).L, with the horizon-aware (non-linear) zenith mapping of the paper and the sun in the +x, y plane (only sunDirection.y matters)',
      'sun disc = E T(observerHeight, direction.y) / (2 pi (1 - cos a)) inside the disc, edge smoothed over the outer 10%; sun light = E T(observerHeight, max(sunDirection.y, muH)) smoothstep(muH - a, muH + a, sunDirection.y)',
      'horizon blend (not physical, this item\'s own design, not from the paper): out = mix(surface, L(normalize(direction.x, 0.003, direction.z)), 1 - 2^(-distance / halfDistance)), L the sky luminance; surface when distance <= 0 or halfDistance <= 0; a direction with no horizontal part (squared length under 1e-12) takes the sun\'s azimuth, +x when the sun has none',
    ],
    note: 'The three tables are rgba16float and sampled with one linear, clamp-to-edge sampler. Radiance is relative to `sunIlluminance` and is not tone mapped. The sky below the horizon is only the air between the observer and the ground, without the ground itself: the caller covers it. The sun disc radiance is about 14000 times `sunIlluminance`, past what a half-float target holds at exposure 1: clamp it in the caller, and a clamp only prevents infinity: how a bloom treats a disc of about 10 pixels at that value was not measured. The horizon blend is an artistic fade, not aerial perspective: a physical version leaves the horizon a sharp line from a camera a few metres above the sea (water 7.9 km away keeps 85% of its light), so this blend, from the example realistic-ocean, gives the soft one. The smoothed edge removes energy: the disc integrates to about 90.5% of `skyViewLutSunLight` (0.81 + 0.19 / 2). Unlike the example, the multi-scatter table ignores the uniform\'s illuminance (the example squares it in the sky); the two agree for the default [1, 1, 1].',
  },
  licence: 'MIT',
  provenance:
    'Extracted from apps/docs/registry/examples/atmosphere (this repository, MIT) by the repository agents in the registry-lane test of 2026-12-02: scaffold and shader written by separate agents against a frozen interface, compared by the native GPU tests against a CPU reference written from the contract.',
  // Median of 120 frames of `encode` when only the sun moves (one 192 x 108 sky-view pass), wall-clock around
  // encode and `gpu.settled()` (`demo/render.ts`), Apple M5 Max (Metal, macOS 27.2.1), measured 2026-12-02.
  frameMs: 0.583 as number | null,
} as const satisfies PrimitiveItemMeta;
