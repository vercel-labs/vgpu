# Card grass

Draw a windblown tuft with three crossed planes and a cutout for the blades.
The layout follows [Pelzer, GPU Gems chapter 7](https://developer.nvidia.com/gpugems/gpugems/part-i-natural-effects/chapter-7-rendering-countless-blades-waving-grass).

## Use

```wgsl
import { cardGrassVertex, cardGrassMask } from "./card-grass.wgsl";
// Vertex: draw 18 triangle-list vertices per instance.
let v = cardGrassVertex(i, root, vec2f(.21,.45), yaw, vec2f(.12,0));
// Pass v.uv to the fragment shader as uv.
if (cardGrassMask(uv, seed) < 0.0) { discard; }
```

## Keep in mind

- Use Y up, width and height in world units, and yaw in radians from +X towards +Z.
- Pass the same XZ displacement to all 18 vertices to move the tips without sliding the roots.
- Disable face culling and keep the seed constant per tuft.
- Replace the mask with an alpha texture for another silhouette; the bottom edge has V equal to zero.

## Check

```sh
pnpm registry:check card-grass
```
