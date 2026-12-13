# block-cloud-layer

Draw drifting stacks of solid boxes and light their faces without a density texture.
This original layer uses the registry’s ray and box intersection.

## Use
```wgsl
import { blockCloudLayerStart, blockCloudLayerStep, blockCloudLayerLight } from "./block-cloud-layer.wgsl";
var s = blockCloudLayerStart(eye, ray, seconds, 1000.0);
for (var i=0u; i<arrayLength(&boxes); i++) { s=blockCloudLayerStep(s,boxes[i]); }
if (s.hit) { color=blockCloudLayerLight(s.normal,toSun,shade,lit); }
```
```ts
const data = blockCloudLayerPack(blockCloudLayerCluster([0, 6, -20]));
boxes.write(data); // bind as array<BlockCloudLayerBox>, 48 bytes each
```
## Options
| Name | Cluster default | What it changes |
| --- | --- | --- |
| center | required | Centre of the lowest slab, y up. |
| size | [12,3,5] | Total width, height and depth, in world units. |
| velocity | [0.3,0,0] | Displacement per second. |
## Keep in mind
- Keep the camera outside the blocks; the test finds entering faces only.
- Use unit vectors for the sun and the ray to get world distances.
- Set the limit to the nearest scene distance to hide clouds behind surfaces.
- Use a short list; each step tests one box, and earlier boxes win ties.
- Custom boxes take half sizes and default to zero velocity.
## Check
`pnpm exec vitest run apps/docs/registry/block-cloud-layer`
