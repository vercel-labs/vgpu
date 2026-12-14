# block-cloud-layer

Draw drifting stacks of solid boxes and light their faces without a density texture.
This original layer uses the registry’s ray and box intersection.

## Use
```wgsl
import { BlockCloudLayerBox, blockCloudLayerSample, blockCloudLayerStep, blockCloudLayerLight } from "./block-cloud-layer.wgsl";
@group(0) @binding(0) var<storage,read> boxes: array<BlockCloudLayerBox>;
// In the fragment shader, before branching:
let dx=dpdx(ray); let dy=dpdy(ray);
var sum=vec3f(0);
for(var tap=0u;tap<4u;tap++) {
var s = blockCloudLayerSample(eye, ray, dx, dy, seconds, 1000.0, tap);
for (var i=0u; i<arrayLength(&boxes); i++) { s=blockCloudLayerStep(s,boxes[i]); }
sum+=select(background,blockCloudLayerLight(s.normal,toSun,shade,lit),s.hit);
}
let color=sum*.25;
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
- Use a unit sun direction. Supply full pixel differences before normalization. Each perturbed ray must be nonzero.
- Four independent rays approximate coverage. `blockCloudLayerSampleCpu(ray,dx,dy,tap)` returns a unit direction. For a point use `blockCloudLayerStart(eye,unitRay,seconds,limit)`.
- Set the limit to the nearest scene distance to hide clouds behind surfaces.
- Use a short list; each step tests one box, and earlier boxes win ties.
- Custom boxes take half sizes and default to zero velocity.
## Check
`pnpm exec vitest run apps/docs/registry/block-cloud-layer`
