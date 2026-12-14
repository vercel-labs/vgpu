# interior-mapping

Shade a recess, display case or room through a flat opening without modelling its walls.
This single-cell variant follows [van Dongen (2008)](https://www.proun-game.com/Oogst3D/CODING/InteriorMapping/InteriorMapping.pdf).

## Use
```wgsl
import { interiorMappingHit, interiorMappingLayer, interiorMappingSlope, interiorMappingSample } from "./interior-mapping.wgsl";
let slope = interiorMappingSlope(ray, right, up, outward, size);
let dx = dpdx(cellCoord); let dy = dpdy(cellCoord); // before fract or branching
// Inside a loop over taps 0u..3u, shade separately and average the four colours.
let cell = interiorMappingSample(cellCoord, dx, dy, tap);
let room = floor(cell); let uv = fract(cell);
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
- Use orthonormal axes, a ray pointing into the opening and positive physical dimensions. WGSL is undefined outside the stated domains.
- `slope` is UV travel per unit of inward depth. CPU equivalents append `Cpu`.
- `hit.uv` jumps across faces and rooms. Avoid implicit mip seams: use `textureSampleGrad(tex, s, hit.uv, dx, dy)` with continuous gradients (transform into face space for accuracy), or `textureSampleLevel`.
- Four taps soften moving face and cell edges; this is not a full minification filter.
- Faces 0–4 are back, left, right, floor and ceiling; side coordinates use depth instead of the fixed axis.
- Supply layer depth between zero and the back; a layer exactly on a wall is hidden.
## Check
`pnpm exec vitest run apps/docs/registry/interior-mapping`
