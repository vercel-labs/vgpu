import type { PrimitiveItemMeta } from '../../lib/item-meta';

/** Registry record of the microfacet water primitive. */
export const meta = {
  slug: 'microfacet-water',
  title: 'Microfacet water',
  kind: 'primitive',
  category: 'water',
  description:
    'Colour of deep open water at one point of its surface, given the normal, the view direction, the sun, the sky and a foam amount: Fresnel reflection of the sky, sun glitter, light scattered back out of the water body, and a diffuse foam layer. A roughness that includes the slope variance of waves too small to draw, so glitter far from the camera widens instead of flickering. WGSL structs and functions with no uniforms, plus the same formulas in TypeScript.',
  dependencies: [],
  // The GGX distribution, visibility and Schlick Fresnel of the glitter come from this primitive.
  uses: ['ggx-microfacet-brdf'],
  files: {
    wgsl: 'microfacet-water.wgsl',
    typescript: 'microfacet-water.ts',
    demo: ['demo/surface.wgsl', 'demo/filtered-glitter.wgsl', 'demo/render.ts'],
    // The page (`/preview/primitives/microfacet-water`) and the card draw the same view.
    page: ['page.tsx', 'demo/shading-view.ts', 'demo/picture.ts', 'demo/surface.wgsl'],
    tests: ['microfacet-water.test.ts', 'gpu.test.ts', 'filtered-glitter.test.ts', 'probe.ts', 'sample-probe.wgsl', 'roughness-probe.wgsl'],
  },
  // One source per term; the last term is this item's own approximation.
  sources: [
    {
      term: 'Fresnel reflectance (Schlick approximation, f0 = 0.02 for an air-water boundary)',
      title: 'An Inexpensive BRDF Model for Physically-based Rendering',
      authors: ['Christophe Schlick'],
      year: 1994,
      venue: 'Eurographics (Computer Graphics Forum 13(3))',
      doi: 'https://doi.org/10.1111/1467-8659.1330233',
      note: 'An approximation: up to 15% off the exact Fresnel of water (at 80 degrees: 0.398 against 0.347).',
    },
    {
      term: 'Sun glitter: GGX distribution and Smith shadowing',
      title: 'Microfacet Models for Refraction through Rough Surfaces',
      authors: ['Bruce Walter', 'Stephen R. Marschner', 'Hongsong Li', 'Kenneth E. Torrance'],
      year: 2007,
      venue: 'Eurographics Symposium on Rendering',
      doi: 'https://doi.org/10.2312/EGWR/EGSR07/195-206',
    },
    {
      term: 'Height-correlated Smith masking-shadowing',
      title: 'Understanding the Masking-Shadowing Function in Microfacet-Based BRDFs',
      authors: ['Eric Heitz'],
      year: 2014,
      venue: 'Journal of Computer Graphics Techniques 3(2)',
      url: 'https://jcgt.org/published/0003/02/03/',
    },
    {
      term: 'Roughness remapping a = roughness^2',
      title: 'Physically-Based Shading at Disney',
      authors: ['Brent Burley'],
      year: 2012,
      venue: 'SIGGRAPH 2012 course notes: Practical Physically Based Shading in Film and Game Production',
      url: 'https://media.disneyanimation.com/uploads/production/publication_asset/48/asset/s2012_pbs_disney_brdf_notes_v3.pdf',
    },
    {
      term: 'Roughness widened by the slope variance of waves too small to draw: alpha\'^2 = alpha^2 + 2 sigma^2',
      title: 'Improved Geometric Specular Antialiasing',
      authors: ['Yusuke Tokuyoshi', 'Anton S. Kaplanyan'],
      year: 2019,
      venue: 'ACM SIGGRAPH Symposium on Interactive 3D Graphics and Games (I3D)',
      note: 'The idea is Toksvig, "Mipmapping Normal Maps" (2005); adding slope variances of independent scales is Olano and Baker, "LEAN Mapping" (I3D 2010). The rule is exact for a Beckmann lobe, whose per-axis slope variance is alpha^2 / 2; GGX has no finite slope variance and takes it by convention. Their cap of 0.18 on the added term is not applied. The widening is the same in every direction.',
    },
  ],
  derivation: {
    equations: [
      'F(c) = f0 + (1 - f0) (1 - c)^5',
      'D = a^2 / (pi (nh^2 (a^2 - 1) + 1)^2), a = roughness^2',
      'Vis = 0.5 / (nl sqrt(nv^2 (1 - a^2) + a^2) + nv sqrt(nl^2 (1 - a^2) + a^2))',
      'sunSpecular = sunLight D Vis F(vh) nl',
      'reflected = F(nv) skyReflection + sunSpecular',
      'body = scatterColor (skyAmbient + sunLight nl / pi)',
      'crest = scatterColor sunLight crestStrength sat(height / crestHeight) sat(V.-L)^4 (0.5 - 0.5 N.L)^2',
      'water = reflected + (1 - F(nv)) (body + crest)',
      'colour = mix(water, foamColor (skyAmbient + sunLight nl / pi), sat(foam))',
      'filteredRoughness = min((roughness^4 + 2 max(lostVariance, 0))^(1/4), max(roughness, 1)), lostVariance a mean per-axis slope variance; alpha^2 = roughness^4 grows by the total (two-axis) variance 2 lostVariance',
    ],
    note: 'The light scattered back out of the water body (body and crest) is this item\'s own approximation, not a paper\'s: the water is treated as a diffuse volume of colour scatterColor lit by sky and sun, plus a glow of wave tops when the sun is behind them. `microfacetWaterFilteredRoughness` does not import fft-ocean: the caller connects the two (`demo/filtered-glitter.wgsl`). In the picture test the filtered result keeps the flicker of the faded sea to about a fifth of the sparkle but its sun reflection is 20 to 35% dimmer than the sparkle at low sun, where Smith masking, which the wider lobe also changes, matters. The specular is not clamped: its largest value, reached when a wave is seen edge-on (nv << nl << roughness^2) with the sun just above the surface, is sunLight / (2 pi roughness^6), about 50 000 * sunLight at roughness 0.12 and 2 400 * sunLight at 0.2.',
  },
  licence: 'MIT',
  provenance:
    'Generated by the repository agents in the registry-lane test of 2026-12-02 (contract, shader and scaffold written by separate agents; the CPU twin was written from the contract only and compared by the GPU test).',
  // The item has no pass of its own. This is the demo frame that calls it in every pixel (`demo/render.ts`:
  // sky plus the 6 * 256 * 512 vertex Gerstner sea, 960 x 540 rgba16float), median of 120 frames after 10 of
  // warm-up, wall-clock around the draws and `gpu.settled()`, Apple M5 Max (Metal, macOS 27.2.1), measured
  // 2026-12-02. Four runs gave medians of 0.83, 0.91, 1.14 and 1.37 ms; the value is their median. It is an
  // upper bound of the item's cost, not a measurement of the item alone.
  frameMs: 1.02 as number | null,
} as const satisfies PrimitiveItemMeta;
