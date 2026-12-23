# fire-smoke-solver

Gas in a 3D box that burns, rises, swirls round solid things and leaves smoke behind.
It follows [Fedkiw, Stam and Jensen (2001)](https://doi.org/10.1145/383259.383260), with sharper transport from [Selle et al. (2008)](https://doi.org/10.1007/s10915-007-9166-4).

## Use
```ts
import { createFireSmokeSolver } from "./fire-smoke-solver";
const fire = await createFireSmokeSolver(gpu, { size: [96, 144, 96], cell: 0.0125,
  emitters: [{ center: [0, 0.05, 0], radius: [0.18, 0.05, 0.18], fuel: 8 }] });
draw.set({ grid: fire.grid, gas: fire.gas, samp: fire.sampler });
frameLoop(gpu, (frame) => { fire.encode(frame, 1 / 60); frame.pass(output, draw); });
```
```wgsl
import { FireSmokeGrid, fireSmokeUv } from "./fire-smoke-solver.wgsl";
let g = textureSampleLevel(gas, samp, fireSmokeUv(grid, world), 0.0); // kelvin above the air, smoke, fuel, flame
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `size`, `cell` | required | Cells per side (multiples of 8) and the width of one, in metres. |
| `emitters` | none | Up to 16 soft ellipsoids that add fuel, smoke, heat or a push. |
| `wicks` | none | A buffer of points that burn, to set any shape on fire. `fire-spread` makes one from a mesh. Found through [lists built on the GPU](https://doi.org/10.1111/j.1467-8659.2010.01725.x) (Yang et al., 2010). |
| `solid` | none | A 3D texture, red above one half where gas cannot go. |
| `closed` | `['-y']` | Sides that are walls; the rest are open air. |
| `cycles` | 2 | More makes the flow stricter around solids. |
| `gas` | see the types | `burnRate`, `flameLife`, `expansion`, `swirl`, `wind`, `gravity`, `cooling`, `smokeYield` and more. |

`emitters`, `wicks` and `gas` also go through `fire.set({ ... })`. `reset()`, `updateSolid()` and `dispose()` do what they say.
## Keep in mind
- Pass the same `dt` every step. Gas is held to six cells a step, so take shorter steps or wider cells for faster flows.
- Smoke alone needs no fuel: give an emitter `smoke` and a `temperature`. Raise `smokeWeight` for fog that sinks.
- Small puffs lag the wind by up to 5%: transport stays sharp and above zero, but is not exactly conserving.
- `swirl` grows with the cell. Lower it for large scenes: `campfire` uses 0.5 at 12 mm, `ashfall` 0.2 at 16 m.
- Draw flames with `fireSmokeSmooth` (after Sigg and Hadwiger, [GPU Gems 2](https://developer.nvidia.com/gpugems/gpugems2/part-iii-high-quality-rendering), chapter 20): a plain read of bright gas shows the grid as steps. Fade the gas near the open sides too. Memory is about 73 bytes per cell.
## Check
`pnpm exec vitest run apps/docs/registry/fire-smoke-solver`
