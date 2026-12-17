# Stochastic density LOD

Fade distant instances one at a time instead of losing a whole row at once.
The per-object thresholds follow [Efficient scenery object rendering](https://patents.google.com/patent/US7158135B2/en).

## Use

```wgsl
import { stochasticDensityKeep } from "../stochastic-density-lod.wgsl";
let weight = stochasticDensityKeep(id, d, view.near, view.far);
```

```ts
import { stochasticDensityKeepCpu } from '../stochastic-density-lod';
const weight = stochasticDensityKeepCpu(id, d, near, far);
```

## Keep in mind

- Keep the same unsigned 32-bit ID for each plant even when reordering the draw list.
- Use the same units for distance and both limits; a reversed or empty range cuts off just past near.
- Each plant fades over one eighth of the range, so allow enough distance for a gradual transition.
- Apply the weight to opacity or scale and skip zero weights when building the instance list.
- Drag Camera dolly in Cut and Fade to compare abrupt and smooth transitions, or use Full to disable thinning.

## Check

`pnpm registry:check stochastic-density-lod`
