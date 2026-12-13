import type { PrimitiveItemMeta } from '../../lib/item-meta';

const url = 'https://github.com/GPUOpen-Effects/FidelityFX-FSR/blob/a21ffb8f6c13233ba336352bdff293894c706575/ffx-fsr/ffx_fsr1.h';
export const meta = {
  slug: 'edge-adaptive-upscale', title: 'Edge adaptive upscale', category: 'post', kind: 'primitive',
  description: 'Reconstruct a larger image with an oriented twelve-tap filter and sharpen it within local contrast limits.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'edge-adaptive-upscale.wgsl', typescript: 'edge-adaptive-upscale.ts',
    passes: ['passes/upsample.wgsl','passes/sharpen.wgsl'],
    demo: ['demo/render.ts', 'demo/picture.ts', 'demo/rings.wgsl'], page: ['page.tsx'],
    tests: ['gpu.test.ts', 'reference.ts'],
  },
  sources: [{ title: 'Edge-adaptive spatial upsampling and robust contrast-adaptive sharpening',
    authors: ['Advanced Micro Devices'], year: 2021, url }],
  derivation: { equations: [
    'p=(pixel+0.5)*inputSize/outputSize-0.5. L=G+(R+B)/2. Bilinear central gradients set the kernel normal.',
    's=square of half the weighted sum of squared saturated gradient ratios. Normal stretch 1+s(1/maxAbsDirection-1), tangent 1-s/2.',
    'b=0.5-0.29s, r=min(1/b, squared stretched radius). Weight (25(0.4r-1)^2-9)(br-1)^2/16. Clamp to enclosing four extrema.',
    'For neighbour extrema m,M and centre C take k=-strength*min(3/16,min(m,C)/(4M),(1-max(M,C))/(4-4m)) across RGB. Output (C+k*sum)/(1+4k).',
  ] },
  screening: { verdict: 'clear with attribution', checked: '2026-12-12',
    copied: [{ what: 'Float spatial and sharpening filter port', licence: 'MIT', url, notice: 'edge-adaptive-upscale.wgsl header' }],
    patents: [{ searched: 'AMD, Lottes, edge-adaptive spatial upsampling', result: 'None found; MIT gives no express patent grant.' }],
  },
  licence: 'MIT', provenance: 'WGSL adaptation of the 2021 float path with exact division, guarded denominators and clamped integer taps. MIT notice included.',
  frameMs: 0.946, // M5 Max, 2026-12-13, median 360p to 720p encode through completion.
} as const satisfies PrimitiveItemMeta;
