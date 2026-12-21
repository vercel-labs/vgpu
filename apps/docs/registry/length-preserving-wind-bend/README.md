# Length-preserving wind bend

Bend a plant in a gust and let its leaves flutter without moving the roots.
This follows Tiago Sousa’s chapter 16 in [GPU Gems 3](https://developer.nvidia.com/gpugems/gpugems3).

## Use

```wgsl
import { windBendMain, windDetailFlutter } from "./length-preserving-wind-bend.wgsl";

fn animatePlant(p: vec3f, normal: vec3f, time: f32, weights: vec2f) -> vec3f {
  let bent = windBendMain(p, vec2f(0.09, 0.03), 0.42);
  return bent + windDetailFlutter(normal, time, vec2f(0.2, 0.7), weights);
}
```

## Options

| Input | Default | What it changes |
| --- | --- | --- |
| `wind`, `bendScale` | required | XZ push in mesh units and nonnegative bend response per unit of height. |
| `seconds`, `phase` | required | Time and the edge and leaf offsets in cycles. |
| `amplitude` | required | Peak travel along the unit normal and vertically, in mesh units. |

## Keep in mind

- Work in Y-up coordinates relative to the root, then add the root back.
- The main bend preserves distance to the root, not the length of each stem segment.
- Flutter adds a separate displacement, so set both weights to zero at attachment points.
- Give a leaf one phase pair and increase the first weight towards its edges.
- Both calls run in your vertex shader without extra passes or buffers.

## Check

```sh
pnpm registry:check length-preserving-wind-bend
```
