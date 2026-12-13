# interior-mapping

Shade a recess, display case or room through a flat opening without modelling its walls.
This follows [van Dongen (2008)](https://www.proun-game.com/Oogst3D/CODING/InteriorMapping/InteriorMapping.pdf).

## Use
```wgsl
import { interiorMappingHit, interiorMappingLayer } from "./interior-mapping.wgsl";
let hit = interiorMappingHit(uv, slope, 1.0);
let panel = interiorMappingLayer(uv, slope, hit, 0.4);
// Sample hit.uv on hit.face, then overlay panel.uv only if panel.visible.
```
```ts
const wall = interiorMappingHitCpu([0.25, 0.5], [-0.5, 0]); // left wall at z=0.5
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| depth | 1 on CPU | Positive distance from the opening to the back. |
## Keep in mind
- `uv` runs right and up from the lower left of the opening, in [0,1].
- `slope` is UV travel per unit of inward depth; divide the local ray's xy by its positive inward z and the opening dimensions.
- Faces 0–4 are back, left, right, floor and ceiling; side coordinates use depth instead of the fixed axis.
- Supply layer depth between zero and the back; a layer exactly on a wall is hidden.
## Check
`pnpm exec vitest run apps/docs/registry/interior-mapping`
