# light-tree

Pick a light that matters to a point out of hundreds or thousands. It follows the idea of [Conty Estevez and Kulla (2018)](https://doi.org/10.1145/3233305).

The preview gives both halves sixteen samples per pixel among 500 lamps: any lamp on the left, the tree on the right.
## Use
```wgsl
import { LightTreeNode, LIGHT_TREE_LEAF, lightTreeStart, lightTreeStep } from "./light-tree.wgsl";
var w = lightTreeStart(u); // a random number from 0 to 1
while (!w.done) {
  let n = nodes[w.index];
  let second = select(n.link, 0u, (n.link & LIGHT_TREE_LEAF) != 0u);
  w = lightTreeStep(w, n, nodes[w.index + 1u], nodes[second], point, normal);
}
if (w.chance > 0.0) { radiance += shade(w.light) / w.chance; }
```
```ts
import { buildLightTree } from './light-tree';
const tree = buildLightTree(lamps.map(({ low, high, watts }) => ({ low, high, power: watts })));
const nodes = storage(gpu, tree.nodes.byteLength, 'read');
nodes.write(tree.nodes);
```
## Keep in mind
- Give every light a box that holds all of it, and a `power` measured the same way for all.
- `w.u` is uniform again after the walk. Use it to pick a place on the light.
- A chance of zero means nothing there can light the point. Add no light and move on.
- If a ray may also hit a light by itself, get that light's chance with `lightTreeFollow` and its entry in `tree.paths`.
- Build again when lights move: about 1.5 ms for 1,000 on an M5 Max. The box ignores which way a lamp points.
## Check
```sh
pnpm exec vitest run apps/docs/registry/light-tree
```
