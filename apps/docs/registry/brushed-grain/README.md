# brushed-grain

Sample straight brush marks along a direction or concentric marks around the local Z axis.
The upper samples show the finish under moving light; the strips below show the signed variation in grey.

## Use
```wgsl
import { brushedGrainLinear, brushedGrainCircular } from "./brushed-grain.wgsl";
let frequency = vec3f(93,110,5);
let sheet = brushedGrainLinear(p,vec2f(1,0),frequency,27u);
let dial = brushedGrainCircular(p,frequency,27u);
let normal = normalize(n + 0.004*dial.xyz);
let roughness = clamp(0.3 + 0.04*dial.w,0.0,1.0);
```
Use `brushedGrainLinearCpu` or `brushedGrainCircularCpu` in TypeScript with tuples in the same order.

## Options
- `p` and `n` are a position and a unit normal in the same local frame. Subtract the dial centre from `p` first.
- `along` sets the direction in XY. Lengths at or below 1e-8 select horizontal strokes.
- `frequency` sets nonnegative noise scales across the marks, in depth and along the breakup axis. Use a small third value for long marks.
- `seed` is an unsigned 32-bit integer. All inputs are required.

## Keep in mind
- One 3D simplex gradient per call. No bindings, textures or screen derivatives.
- XYZ gives a bump direction in noise units, not a unit normal. W lies in [-1, 1].
- Circular breakup uses local Y to avoid an angle seam. The radial slope fades within 0.01 local units of the centre.
- Reduce frequency or fade the effect when marks become smaller than a pixel.

## Check
```sh
pnpm exec vitest run apps/docs/registry/brushed-grain
```
