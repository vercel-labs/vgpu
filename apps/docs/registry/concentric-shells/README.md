# Concentric shells

Give a surface short fur, moss or grass with translucent layers.
This follows [Lengyel, Praun, Finkelstein and Hoppe (2001)](https://people.csail.mit.edu/ericchan/bib/pdf/p227-lengyel.pdf).

## Use

```wgsl
import { shellOffset, shellCoverage } from "./concentric-shells.wgsl";
// Vertex: draw instances 1 through count above an opaque base.
let point = shellOffset(position, unitNormal * lengthOfFur, layer, count);
// Fragment: use the same surface coordinates on every layer.
let alpha = shellCoverage(strands, linearSampler, uv, layer, count);
```

```ts
const coat = await createConcentricShells(gpu, { layers: 32 });
frame(gpu, f => coat.encode(f)); // bake once before drawing
// Bind coat.volume as strands and coat.sampler as linearSampler.
coat.set({ layers: 16 }); // draw coat.layers instances, no new bake
```

## Options

| Name | Default | Effect |
| --- | --- | --- |
| layers | 32 | Integer from 1 to 64; fewer layers leave visible gaps. |

## Keep in mind

- Rebuild the demo mesh and its baked shadows with Blender 5.2.3 using the command in `demo/model.py`.
- Blend from the base outwards on front faces and leave depth writes off for the coat.
- The repeating 128 × 128 × 32 texture takes 2 MiB and needs no screen resize.
- Invalid counts throw a RangeError without changing the previous count.
- Creation rejects on compile failure; call `coat.dispose()` after your last draw.

## Check

`pnpm registry:check concentric-shells`
