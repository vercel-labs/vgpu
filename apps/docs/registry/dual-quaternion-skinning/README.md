# dual-quaternion-skinning

Twist a joint without pinching the mesh at its middle.
Based on [Skinning with Dual Quaternions](https://users.cs.utah.edu/~ladislav/kavan07skinning/kavan07skinning.pdf).

## Use
```wgsl
import { DualQuaternion, dualQuaternionBlend, dualQuaternionTransform, dualQuaternionNormal } from "./dual-quaternion-skinning.wgsl";
@group(0) @binding(0) var<uniform> joints: array<DualQuaternion, 64>;
fn skin(i: vec4u, weights: vec4f, restPosition: vec3f, restNormal: vec3f) -> mat2x3f {
let q = dualQuaternionBlend(array(joints[i.x], joints[i.y], joints[i.z], joints[i.w]), weights);
let position = dualQuaternionTransform(q,restPosition);
let normal = dualQuaternionNormal(q,restNormal);
return mat2x3f(position, normal);
}
```
```ts
import { dualQuaternionFromMatrix } from './dual-quaternion-skinning';
const palette = new Float32Array(64 * 8);
jointMatrices.forEach((matrix, i) => dualQuaternionFromMatrix(matrix, palette, i * 8));
```
## Keep in mind
- Use column-major rigid matrices only: scale, shear and reflections throw.
- Supply four weights in [0,1]; negative weights are ignored and all zeros leave the vertex alone.
- At exactly half a turn either direction is shortest, so keep the signs consistent across frames.
- The preview shows radius preservation under axial twist, not general volume preservation.
- Bends can bulge: a 90° bend with weights fading over ±2 radii reached 1.31× the radius; shorten the falloff at elbows and knees.
## Check
```sh
pnpm exec vitest run apps/docs/registry/dual-quaternion-skinning
node apps/docs/registry/dual-quaternion-skinning/demo/benchmark.mjs
```
