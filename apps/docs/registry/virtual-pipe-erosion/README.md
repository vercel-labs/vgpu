# virtual-pipe-erosion

Let water cut channels into a square grid of heights and deposit the soil downstream.
Based on [Mei, Decaudin and Hu (2007)](https://nlpr.ia.ac.cn/2007papers/gjhy/gh116.pdf) with conservative sediment transport.

## Use
```ts
const sim = await createVirtualPipeErosion(gpu, {size, initial});
sim.set({rain: 0.01, evaporation: 0.03});
frame(gpu, f => sim.encode(f, 0.05));
const cells = new Float32Array(await sim.state.read());
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| size | required | Side in one-metre cells, 2 to 1024. |
| initial | required | Row-major Float32Array of bed, water and sediment in metres and source in m/s. |
| rain | 0 | Water added everywhere in m/s (0 to 1), via `set`. |
| evaporation | 0 | Fraction lost per second (0 to 1), via `set`. |

## Resize and cleanup
```ts
sim.reset(); // restore the initial field between frames
sim.dispose(); // recreate to change size
```
## Keep in mind
- Pass elapsed seconds up to 0.1 per step; take shorter steps for steep slopes.
- Walls hold water in, so stop rain or enable evaporation to prevent flooding.
- Each step adds six dispatches; four buffers take 64 MiB at 1024².
- Only bed can be negative and initial magnitudes must not exceed 10000.

## Check
```sh
pnpm exec vitest run apps/docs/registry/virtual-pipe-erosion
```
