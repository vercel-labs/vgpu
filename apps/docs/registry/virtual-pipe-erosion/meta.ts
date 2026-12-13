import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'virtual-pipe-erosion', title: 'Virtual pipe erosion', kind: 'primitive', category: 'terrain',
  description: 'Water runs down a height field, cutting channels and carrying sediment to quieter ground.',
  dependencies: ['vgpu'], uses: [],
  files: {
    wgsl: 'pipe.wgsl', typescript: 'erosion.ts', passes: ['passes/step.wgsl'],
    page: ['page.tsx','demo/slope-view.ts','demo/slope.wgsl'], tests: ['gpu.test.ts'],
  },
  sources: [{ title: 'Fast Hydraulic Erosion Simulation and Visualization on GPU',
    authors: ['Xing Mei','Philippe Decaudin','Bao-Gang Hu'], year: 2007, url: 'https://nlpr.ia.ac.cn/2007papers/gjhy/gh116.pdf' }],
  derivation: {
    equations: ['d1=d+dt(rain+source)', 'F=max(0,F+9.81 dt Δhead) scaled so dt sum(F) ≤ d1',
      'd2=d1+dt sum(in-out)', 'C=capacity sin(max(minTilt,atan(slope))) speed ramp', 'transfer=dt (C-s) times dissolve or deposit',
      'donated sediment=(s+transfer) dt F/d1', 'depth=d2(1-evaporation dt)'],
    note: 'Closed walls, one metre cells, one-sided slopes at walls. Our optional addition to Mei eq. 10 multiplies capacity by min(1,d2/depthRamp), replacing speed with discharge divided by ramp depth in thin films. Conservative donor fluxes replace semi-Lagrangian sediment sampling.',
  },
  licence: 'MIT', provenance: 'Independent implementation of the paper with a conservative transport step.',
  screening: { verdict: 'clear', checked: '2026-12-13', patents: [{searched: 'Hydraulic erosion',
    result: 'None found in screening; US8878856 uses a different particle method.'}], copied: [] },
  frameMs: null,
} as const satisfies PrimitiveItemMeta;
