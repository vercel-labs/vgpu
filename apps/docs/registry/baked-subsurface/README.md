# baked-subsurface

Wax, skin, jade or marble in real time: random walks inside a mesh are followed once, then lights can move freely.
Storing how light passes between points of a surface follows [Lensch et al. (2002)](http://graphics.stanford.edu/~lensch/proj/Disco/lensch_PG02.pdf).

## Use
```ts
import { subsurfaceMedium } from "../random-walk-subsurface/random-walk-subsurface";
import { createBakedSubsurface } from "./baked-subsurface";
const medium = subsurfaceMedium({ colour: [0.2, 0.5, 0.2], radius: [0.03, 0.05, 0.02] });
const baked = await createBakedSubsurface(gpu, { positions, indices, medium });
lighting.set({ irradiance: baked.irradiance }); // your compute shader writes the light at each vertex
solid.set({ scattered: baked.scattered });      // your vertex shader reads the light leaving it, over π
frameLoop(gpu, (frame) => {
  baked.encodeBake(frame);                      // a part of the bake each frame, nothing once finished
  frame.computePass((pass) => pass.dispatch(lighting, groups));
  baked.encode(frame);
  frame.pass(output, solid);
});
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `positions`, `indices` | required | A closed mesh with evenly spaced vertices, up to 131,072 at 128 links. |
| `detail` | none | A finer mesh to light and draw instead: `{ positions, normals, indices }`. |
| `prepared` | none | Instead of the mesh: what `prepareBakedSubsurface(mesh)` made of it, in a worker. |
| `walks` | 1024 | Random walks per vertex: more is smoother and slower to bake. |
| `links` | 128 | Connections per vertex, 16 bytes each. With fewer, light from afar gets blurrier. |

`set({ medium, walks })` bakes again. A preview comes first; when `version` changes, `encode(frame, blend)` can fade to it.
## Resize and cleanup
Nothing depends on the picture's size. `baked.dispose()` frees everything.
## Keep in mind
- The mesh cannot deform: a new shape needs a new bake. Moving or turning it whole is fine.
- `irradiance` is all the light at a vertex: lamps, shadows, bounces. `baked.tree` is a `sah-bvh` for your shadow rays.
- Preparing a large mesh takes seconds of CPU: use a worker, as `translucent-statues` does.
- Nothing shows until `ready`. Pass a higher second number to `encodeBake` to bake more per frame.
- Light finer than the vertices is lost. Give `detail` for wrinkles and sharp shadows.
## Check
`pnpm exec vitest run apps/docs/registry/baked-subsurface`
