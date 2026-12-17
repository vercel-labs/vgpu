# warm-cool-tone-shading

Shade a surface from blue to yellow while leaving dark outlines visible on the side facing away from the light.
This follows [Gooch et al., §§4.2 and 4.4](https://users.cs.northwestern.edu/~ago820/SIG98/gooch98.pdf).

## Use
```wgsl
import { WarmCoolToneParams, warmCoolTone } from "./warm-cool-tone-shading.wgsl";
let params = WarmCoolToneParams(0.55, 0.3, 0.25, 0.5);
let tone = warmCoolTone(dot(normal, light), base, params);
```
```ts
import { warmCoolToneCpu, warmCoolToneParams } from './warm-cool-tone-shading';
const tone = warmCoolToneCpu(0, [1, 0, 0], warmCoolToneParams()); // [0.525, 0.15, 0.275]
```

## Options
| warmCoolToneParams | Default | What it changes |
| --- | --- | --- |
| b | 0.55 | Blue added on the cool side. |
| y | 0.3 | Yellow added on the warm side. |
| alpha | 0.25 | Base colour retained on the cool side. |
| beta | 0.5 | Base colour retained on the warm side. |

## Keep in mind
- Pass the signed dot product of a unit outward normal and a unit direction toward the light, including negative values.
- Facing the light gives warm (+1) as in §4.4, not cool as printed in Eq. 2.
- Colours are not clipped, so keep both `b + alpha` and `y + beta` at most one for base colours in [0, 1] and nonnegative settings.
- Draw outlines and highlights separately.

## Check
```sh
pnpm exec vitest run apps/docs/registry/warm-cool-tone-shading
```
