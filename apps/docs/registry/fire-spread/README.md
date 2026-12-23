# fire-spread

Set any mesh on fire at one spot and let it spread: the surface warms, catches, burns away and chars.
It feeds a `fire-smoke-solver`, whose flames then warm the rest of the mesh. Points are placed with the [R2 sequence](https://extremelearning.com.au/unreasonable-effectiveness-of-quasirandom-sequences/) of Martin Roberts.

## Use
```ts
import { createFireSpread, fireSpreadPoints } from "./fire-spread";
const points = fireSpreadPoints(positions, indices, cell); // one point per cell of surface, or closer
const spread = await createFireSpread(gpu, { points });
const fire = await createFireSmokeSolver(gpu, { size, cell, wicks: { points: spread.wicks } });
spread.ignite([0, 0.1, 0], 0.08);                          // metres: a match held here
frame(gpu, (f) => { spread.encode(f, fire, dt); fire.encode(f, dt); });
```
```wgsl
import { fireSpreadTexel, fireSpreadChar } from "./fire-spread.wgsl";
let s = textureLoad(state, fireSpreadTexel(nearest), 0); // spread.state; `nearest` from fireSpreadNearest, per vertex
albedo = mix(wood, soot, fireSpreadChar(s));             // s: heat in kelvin, fuel left, how strongly it burns
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `catchTime` | 0.7 | Seconds in a flame before it catches. Longer spreads slower. |
| `reach` | 0.03 | How far a burning edge warms the surface beside it, in metres. |
| `burnTime`, `variety` | 14, 0.6 | Seconds each point burns, and how much points differ. |
| `ignition`, `coolTime` | 330, 2.5 | Kelvin above the air at which it lights, and seconds it stays hot after. |
| `places` | none | Your own buffer of where the points are now, for a mesh that moves. |

All but `places` also go through `spread.set({ ... })`. `reset()` makes it whole again, and `dispose()` frees it.
## Keep in mind
- Call `spread.encode` before the solver's own, with the same `dt`.
- `spread.state` swaps between two textures: bind it again after every `encode`.
- Fire climbs by itself, because its gas rises. `reach` and `catchTime` set how it creeps sideways and down.
- The fourth number of a point is its strength. Lower it for thin twigs, or set 0 where it must not burn.
- The mesh keeps its shape. Hide or shrink what has burnt away in your own vertex shader.
## Check
`pnpm exec vitest run apps/docs/registry/fire-spread`
