# dual-quaternion-skinning

Twist a joint without pinching the mesh at its middle.
Based on [Skinning with Dual Quaternions](https://users.cs.utah.edu/~ladislav/kavan07skinning/kavan07skinning.pdf).

## Use
```wgsl
import { DualQuaternion, dualQuaternionBlend, dualQuaternionTransform, dualQuaternionNormal } from "./dual-quaternion-skinning.wgsl";
let q = dualQuaternionBlend(array(a,b,a,a),vec4f(1.-t,t,0,0));
let position = dualQuaternionTransform(q,restPosition);
let normal = dualQuaternionNormal(q,restNormal);
```
```ts
import { dualQuaternionFromMatrix } from './dual-quaternion-skinning';
const [realX, realY, realZ, realW, dualX, dualY, dualZ, dualW] = dualQuaternionFromMatrix(jointTimesInverseBind);
```
## Keep in mind
- Use column-major rigid matrices only: scale, shear and reflections throw.
- Supply four weights in [0,1]; negative weights are ignored and all zeros leave the vertex alone.
- At exactly half a turn either direction is shortest, so keep the signs consistent across frames.
- The left cylinder uses linear blending and the right one uses dual quaternions.
## Check
```sh
pnpm exec vitest run apps/docs/registry/dual-quaternion-skinning
```
