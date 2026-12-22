# Volume segment

Add light from a layer of fire or fog while dimming what lies behind it. This is an independent implementation of the Beer–Lambert law, not a specific paper.

## Use
```wgsl
import { volumeSegmentStart, volumeSegmentStep } from "./volume-segment/segment.wgsl";

let front = volumeSegmentStep(volumeSegmentStart(), vec3f(0.1, 1.8, 3.7), 4.0, 0.5);
let ray = volumeSegmentStep(front, vec3f(1.4, 0.64, 0.11), 0.0, 0.7);
let colour = ray.rgb + ray.w * vec3f(0.1);
```
```ts
import { volumeSegmentStartCpu, volumeSegmentStepCpu } from './volume-segment/segment';
const front = volumeSegmentStepCpu(volumeSegmentStartCpu(), [0.1, 1.8, 3.7], 4, 0.5);
```

## Keep in mind
- Append layers from near to far; the fourth component is transmission, not opacity.
- Supply linear light per unit length, extinction per unit length and distance, in that order.
- Negative extinction or distance becomes zero; a clear layer two units thick adds twice its source light.
- Use shorter steps where the source or extinction varies, and apply display mapping only after the last step.
- Your shader owns the loop; the functions add no passes or bindings.
- See it carry thin flames in `campfire` and dense ash in `ashfall`; `volume-lighting` works out the light to feed it.

## Check
```sh
pnpm exec vitest run apps/docs/registry/volume-segment
```
