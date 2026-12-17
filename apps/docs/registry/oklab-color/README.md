# oklab-color

Converts colours to and from Oklab and Oklch, where gradients and palettes keep an even lightness and a steady hue.
It follows Björn Ottosson's [A perceptual color space for image processing](https://bottosson.github.io/posts/oklab/) (2020).

## Use
```wgsl
import { oklabMix, oklabFromLinearSrgb, oklchFromOklab, oklabFromOklch, linearSrgbFromOklab } from "./oklab-color.wgsl";
let ramp = oklabMix(vec3f(0.0, 0.0, 1.0), vec3f(1.0, 1.0, 1.0), uv.x); // blue to white, stays blue
var lch = oklchFromOklab(oklabFromLinearSrgb(color)); // (L, C, h), h in radians
lch.z += 0.5; // rotate the hue, same lightness
let shifted = linearSrgbFromOklab(oklabFromOklch(lch)); // may leave 0..1: clamp before display
```
```ts
import { oklabLinearFromSrgb, oklabMixCpu } from "./oklab-color";
const orange = oklabLinearFromSrgb([1, 0.533, 0]); // #ff8800 as linear sRGB, for a uniform
const middle = oklabMixCpu(orange, [0, 0, 1], 0.5);
```
## Keep in mind
- Every colour is linear sRGB, not the 0..1 display values of a colour picker or hex code: decode those first with `oklabLinearFromSrgb` (WGSL and TypeScript), and encode back with `oklabSrgbFromLinear`.
- Colours made in Oklab or Oklch can fall outside what sRGB shows, so `linearSrgbFromOklab` may return values below 0 or above 1: clamp or reduce the chroma.
- Hue is in radians from -pi to pi, not degrees; a grey has hue 0, and the hue of a nearly grey colour jumps around.
- `oklabMix` does not clamp `t`: values outside 0..1 extrapolate.
- Each conversion is two 3 x 3 products and three cube roots; mix once per pixel, not per light. Keep the MIT notice at the top of `oklab-color.wgsl` and `oklab-color.ts`.
## Check
```sh
pnpm exec vitest run apps/docs/registry/oklab-color
```
