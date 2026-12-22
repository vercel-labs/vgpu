# strand-anisotropic-highlights

Draw a narrow glint toward the tips and a wider, tinted reflection toward the roots.
This uses [Scheuermann’s shifts](https://history.siggraph.org/wp-content/uploads/2022/12/2004-Talks-Scheuermann_Practical-Real-Time-Hair-Rendering-and-Shading.pdf) with [Kajiya–Kay diffuse and a half-vector approximation of specular (p. 276, eqs. 14–15)](https://www.cs.drexel.edu/~deb39/Classes/Papers/p271-kajiya.pdf#page=6), not the original cone falloff.

## Use

```wgsl
import { strandShiftTangent, strandSpecular, strandDiffuse } from "./strand-anisotropic-highlights.wgsl";

// Inside your shader, sample a shift texture along the strands.
let h = normalize(light + front);
let jitter = (fibre.r - 0.5) * 0.13;
let tip = strandSpecular(strandShiftTangent(t, n, 0.23 + jitter), h, 110.0);
let root = strandSpecular(strandShiftTangent(t, n, -0.28 + jitter), h, 44.0);
let diffuse = strandDiffuse(t, light);
let copper = vec3f(0.38, 0.12, 0.07) * diffuse;
let sheen = vec3f(0.95, 0.91, 0.83) * tip + vec3f(1, 0.39, 0.15) * root * fibre.b;
```

## Keep in mind

- Supply unit directions in one space, with the root-to-tip tangent `t` perpendicular to the outward normal `n`.
- Skip specular when the light and eye (`front`) point in opposite directions, since their sum has no direction.
- Use positive exponents; larger values narrow the reflection.
- Keep the tangent direction consistent because the highlight fades on its back side.
- Use the matching `Cpu` functions with three-number tuples to evaluate the same terms in TypeScript.

## Check

```sh
pnpm exec vitest run apps/docs/registry/strand-anisotropic-highlights
```
