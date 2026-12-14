import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'stable-fluids', title: 'Stable fluids', kind: 'primitive', category: 'simulation',
  description: 'Carry dye through a periodic two-dimensional flow with viscosity, pressure and optional vorticity confinement.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'stable-fluids.wgsl', typescript: 'stable-fluids.ts', passes: ['passes/solve.wgsl','passes/pressure.wgsl','passes/coarse.wgsl','passes/restrict.wgsl','passes/correct.wgsl'],
    page: ['page.tsx','demo/picture.ts','demo/fluid-view.ts','demo/dye.wgsl'], tests: ['gpu.test.ts','reference.ts'],
  },
  sources: [{title:'Stable Fluids',authors:['Jos Stam'],year:1999,url:'https://www.dgp.toronto.edu/public_user/stam/reality/Research/pdf/ns.pdf'},
    {title:'Visual Simulation of Smoke',authors:['Ronald Fedkiw','Jos Stam','Henrik Wann Jensen'],year:2001,doi:'10.1145/383259.383260'}],
  derivation: {equations:['q* = q(x − dt v); (I − ν dt Δ)v = v*','F = ε curl (Ny, −Nx), N = normalized gradient of absolute curl','Δp = backward divergence of v; v ← v − forward gradient of p', 'V-cycle: 3 weighted Jacobi sweeps, restrict b−Δp with tensor [1,2,1]/4, solve for coarse error, add bilinear correction, 3 more sweeps']},
  licence:'MIT', provenance:'Original periodic finite differences and weighted Jacobi sweeps from the equations, without copied code or data.',
  screening: {verdict:'clear', checked:'2026-12-13', patents:[
    {searched:'Stable fluids', result:'US6266071B1 expired 2018-11-20.'},
    {searched:'Periodic Poisson multigrid with weighted Jacobi', result:'No matching claim identified in the limited screen. US9111056B2 concerns a particle and level-set system, absent here.', url:'https://patents.google.com/patent/US9111056B2/en'},
    {searched:'Vorticity confinement in smoke simulation', result:'No direct match found for the 2001 smoke force. US9390205B2 describes aircraft vortex refinement, not used here.', url:'https://patents.google.com/patent/US9390205B2/en'},
  ], copied:[]},
  frameMs: null,
} as const satisfies PrimitiveItemMeta;
