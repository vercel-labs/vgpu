# depth-footprint

Measure how much of a four-texel patch lies in front of a depth, and how far away that part is.
This original filter compares first, so a gap between layers never becomes a surface.
The preview compares nearest sampling with the filter; colour shows mean depth and opacity shows coverage.

## Use
```wgsl
import { depthFootprintGather } from "./depth-footprint.wgsl";
@group(0) @binding(0) var depths: texture_2d<f32>;
@group(0) @binding(1) var point: sampler;
@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let pair = depthFootprintGather(depths,point,uv,.8,0.0);
  return vec4f(vec3f(pair.x),1);
}
```
Already have four samples? Call `depthFootprint` directly in WGSL or TypeScript:
```ts
import { depthFootprint } from './depth-footprint';
const [coverage, sum] = depthFootprint([1,3,4,2], [.5,.5], 3); // .5, .75
```

## Options
| Name | Default | Effect |
| --- | --- | --- |
| feather | 0 | Give hits within this distance of the threshold gradually less weight. |

## Keep in mind
- Use finite forward depths in matching units; a tie is not a hit.
- The gather reads red at level zero with your sampler's addressing and normalized coordinates.
- Supply values in bottom-left, bottom-right, top-right, top-left order and a phase from zero to one from the top-left texel centre.
- Add pairs across taps, then divide the second sum by the first only if coverage is positive.
- Pass a nonnegative feather explicitly in WGSL; the TypeScript helper rejects invalid inputs with `RangeError`.

## Check
`pnpm exec vitest run apps/docs/registry/depth-footprint`
