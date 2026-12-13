import type { PrimitiveItemMeta } from '../../lib/item-meta';

/** Registry record of the filmic tone curves primitive. */
export const meta = {
  slug: 'filmic-tone-curves',
  title: 'Filmic tone curves',
  kind: 'primitive',
  category: 'post',
  description:
    'Tone curves that turn linear scene radiance into display values: Reinhard and extended Reinhard (per channel or on luminance), Hable\'s filmic curve with its parameters, and PBR Neutral, which keeps hues up to the highlights. Exact inverses of extended Reinhard, Hable and PBR Neutral. WGSL functions with no uniforms, a uniform builder for the Hable parameters, and the same formulas in TypeScript.',
  dependencies: [],
  files: {
    wgsl: 'filmic-tone-curves.wgsl',
    typescript: 'filmic-tone-curves.ts',
    // The page (`/preview/primitives/filmic-tone-curves`) and the card draw the same view.
    page: ['page.tsx', 'demo/curves-view.ts', 'demo/curves.wgsl'],
    tests: ['filmic-tone-curves.test.ts', 'gpu.test.ts', 'probe.ts', 'sample-probe.wgsl'],
  },
  sources: [
    {
      term: 'Reinhard (eq. 3) and extended Reinhard with a white point (eq. 4)',
      title: 'Photographic Tone Reproduction for Digital Images',
      authors: ['Erik Reinhard', 'Michael Stark', 'Peter Shirley', 'James Ferwerda'],
      year: 2002,
      venue: 'ACM Transactions on Graphics 21(3), SIGGRAPH 2002; University of Utah technical report UUCS-02-001',
      url: 'https://www-old.cs.utah.edu/docs/techreports/2002/pdf/UUCS-02-001.pdf',
      note: 'The paper applies eq. 4 to the luminance of an image already scaled by its key; this item leaves the scaling to the caller\'s exposure and offers the curve per channel and on Rec. 709 luminance.',
    },
    {
      term: 'Hable filmic curve and its constants',
      title: 'Filmic Tonemapping Operators',
      authors: ['John Hable'],
      year: 2010,
      venue: 'Blog post',
      url: 'http://filmicworlds.com/blog/filmic-tonemapping-operators/',
      note: 'Written from the formula and its seven constants (A 0.15, B 0.50, C 0.10, D 0.20, E 0.02, F 0.30, W 11.2) and the exposure bias of 2; the post states no code licence, so no code is copied.',
    },
    {
      term: 'PBR Neutral',
      title: 'PBR Neutral tone mapping specification',
      authors: ['Emmett Lalish'],
      year: 2024,
      venue: 'Khronos Group, ToneMapping repository',
      url: 'https://github.com/KhronosGroup/ToneMapping/tree/main/PBR_Neutral',
      note: 'Written from the equations of the specification page (F90 0.04, Ks 0.8 - F90, Kd 0.15); the sample shader of the repository is not copied. The inverse is derived here: the page says the curve is analytically invertible but does not give the inverse.',
    },
  ],
  derivation: {
    equations: [
      'reinhard(L) = L / (1 + L), per channel, L = max(colour, 0)',
      'reinhardExtended(L, W) = L (1 + L / W^2) / (1 + L); reinhardExtended(W, W) = 1',
      'on luminance: Y = 0.2126 R + 0.7152 G + 0.0722 B; colour * reinhardExtended(Y, W) / Y; 0 when Y <= 0',
      'reinhardExtended^-1(y, W) = (W^2 / 2) (y - 1 + sqrt((y - 1)^2 + 4 y / W^2)), y = sat(y)',
      'f(x) = (x (A x + C B) + D E) / (x (A x + B) + D F) - E / F; hable(L) = f(b L) / f(W); hable(W / b) = 1',
      'hable^-1(y): z = sat(y) f(W) + E / F, x >= 0 root of A (z - 1) x^2 + B (z - C) x + D (z F - E) = 0, L = x / b',
      'pbrNeutral: x = min(c); f = x - x^2 / (4 F90) for x <= 2 F90, else F90; p = max(c - f); c - f when p <= Ks',
      'pbrNeutral, p > Ks: pn = 1 - (1 - Ks)^2 / (p + 1 - 2 Ks); g = 1 / (Kd (p - pn) + 1); (c - f) (pn / p) g + pn (1 - g)',
      'pbrNeutral^-1(o), o = clamp(o, 0, 0.9999): when max(o) > Ks, pn = max(o), p = (1 - Ks)^2 / (1 - pn) - 1 + 2 Ks, c - f = (o - pn (1 - g)) p / (pn g); then m = min(c - f), x = m + F90 when m > F90 else sqrt(4 F90 m), c = (c - f) + x - m',
    ],
    note: 'Inputs are linear radiance already multiplied by the caller\'s exposure; outputs are linear display values to encode as sRGB. Negative channels are taken as 0 by every forward curve (the sources assume non-negative input; PBR Neutral would otherwise shift a negative channel through its offset). The inverses accept display values 0..1 (PBR Neutral 0..0.9999, since 1 is reached only at infinity). The CPU twins validate (finite numbers, white above 0, a Hable curve that rises from 0 to 1 at white) and throw a RangeError naming the field; the WGSL does not check and gives infinities or NaN for a white of 0.',
  },
  licence: 'MIT',
  provenance:
    'Written for this repository on 2026-12-12 from the three sources above: the CPU twins first, from the equations, then the WGSL, compared on a native adapter by `gpu.test.ts`. Gallery examples carry their own copies of other curves (a rational fit of a film-style curve in about a dozen, one log-encoded fit, one copy of PBR Neutral, one Lottes curve); only the screened curves are here.',
  // A tone curve is a few arithmetic operations per pixel inside the caller's own pass; it has no pass to time.
  frameMs: null as number | null,
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [
      { searched: 'rational filmic tone curves (Reinhard 2002, Hable 2010)', result: 'none found' },
      {
        searched: 'display-mapping curves with toe and shoulder',
        result: 'US11025961 (Dolby) claims a display-mapping curve with a one-to-one middle and Hermite-spline toe and shoulder, a different form from these curves; not read in full',
      },
    ],
    copied: [],
    avoidNames: ['Khronos (the item is not named after it)'],
  },
} as const satisfies PrimitiveItemMeta;
