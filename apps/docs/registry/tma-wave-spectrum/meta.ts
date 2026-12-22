import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'tma-wave-spectrum', title: 'TMA wave spectrum', kind: 'primitive', category: 'water',
  description:
    'Ocean waves shaped by the wind, how far it has blown over open water and the depth below, with swell.',
  dependencies: ['vgpu'], uses: ['fft-ocean', 'pcg-hash'],
  files: {
    wgsl: 'tma-wave-spectrum.wgsl', typescript: 'tma-wave-spectrum.ts',
    passes: ['passes/initial.wgsl'], page: ['page.tsx', 'demo/picture.ts', 'demo/picture.wgsl'],
    tests: ['spectrum.test.ts', 'gpu.test.ts', 'probe.wgsl'],
  },
  sources: [{
    title: 'Empirical Directional Wave Spectra for Computer Graphics', authors: ['Christopher J. Horvath'],
    year: 2015, doi: 'https://doi.org/10.1145/2791261.2791267',
  }],
  derivation: { equations: [
    'w²=g k tanh(kh), p=22(g²/(UF))^(1/3), alpha=0.076(U²/(Fg))^0.22.',
    'J=alpha g² w^-5 exp(-1.25(p/w)^4) 3.3^exp(-0.5((w-p)/(sigma p))²), sigma=0.07 below peak, 0.09 above.',
    'x=w sqrt(h/g); Phi=x²/2 up to 1, then 1-max(0,2-x)²/2. S(K)=J Phi D (dw/dk)/k.',
    'D proportional to |cos((theta-direction)/2)|^(2s), Mitsuyasu s plus 16 tanh(p/w) swell², integral 1.',
    'h0(K)=256² (2 pi / patchSize) sqrt(S(-K)/2) normal exp(i phase); positive time exponent.',
  ] },
  screening: {
    verdict: 'clear', checked: '2026-12-12', copied: [],
    patents: [{ searched: 'Horvath, TMA wave spectrum', result: 'None found. US11010509B2 concerns advection and diffusion, not the spectrum.' }],
  },
  licence: 'MIT', provenance: 'Original implementation of the equations with scalar quadrature as a reference.',
  frameMs: null,
} as const satisfies PrimitiveItemMeta;
