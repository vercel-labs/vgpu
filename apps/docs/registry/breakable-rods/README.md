# breakable-rods

Branches, poles or struts tied together where they touch. The whole stands still until you weaken it; then whatever is cut off from the ground snaps, falls and piles up.
Every unbroken piece moves as a rigid body, pushed by springs where it touches others: [Cundall and Strack (1979)](https://doi.org/10.1680/geot.1979.29.1.47), on the GPU as in [Harada (2007)](https://developer.nvidia.com/gpugems/gpugems3/part-v-physics-simulation/chapter-29-real-time-rigid-body-simulation-gpus). A joint breaks when it is bent too hard.

## Use
```ts
import { breakableRodsSkin, createBreakableRods } from "./breakable-rods";
// points: x, y, z, radius of each, one rod after the other. counts: how many points each rod has.
const rods = await createBreakableRods(gpu, { points, counts });
const skin = breakableRodsSkin(points, counts);           // a tube around every rod, for a vertex buffer
strength[42] = 0;
rods.strength.write(strength);                            // one number a point: 1 sound, 0 breaks it there
frame(gpu, (f) => rods.encode(f, 1 / 60));
```
```wgsl
import { rodSkin } from "./breakable-rods.wgsl";
let v = rodSkin(shown, piece, offset, across, stride, 1.0); // rods.shown, then one vertex of the skin
clip = camera * vec4f(v.place, 1.0);                        // v.across is the normal; v.whole is 0 at a break
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `tie` | 0.02 | Rods closer than this are tied, in metres. |
| `overhang` | 1000 | How far a part may reach sideways from its foot. Weak wood reaches less. |
| `span` | 3 | Strength: the longest level rod, in metres, that carries its own weight when held at one end. |
| `gap` | 0.9 of the spacing | How far apart fallen points keep. |
| `ground`, `gravity`, `drag`, `grip` | 0, -9.81 down, 0.3, 0.6 | The floor, the pull, air drag, and friction. |

`rods.set({ ... })` changes all but `tie`, `gap` and `ground`. `reset()` builds it up again at the next `encode`, and `dispose()` frees it.
## Keep in mind
- Space the points evenly, 3 to 6 cm for branches. `breakableRodsPlan(points, counts).loose` counts points nothing holds up.
- Standing parts do not sway. Loose rods are stiff, so this is not for rope or cloth. Every point weighs the same.
- What rests on a fallen heap only leans on it: standing wood never counts it as support.
- `strength`, `places` and `speeds` are storage buffers, so a shader can weaken the rods. See the `burning-stag` example.
## Check
`pnpm exec vitest run apps/docs/registry/breakable-rods`
