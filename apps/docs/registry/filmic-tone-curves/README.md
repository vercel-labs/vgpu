# filmic-tone-curves

Turns bright linear colour into display colour without clipping: four tone curves and three inverses.
It follows [Reinhard et al. (2002)](https://www-old.cs.utah.edu/docs/techreports/2002/pdf/UUCS-02-001.pdf), [Hable (2010)](http://filmicworlds.com/blog/filmic-tonemapping-operators/) and the [PBR Neutral specification](https://github.com/KhronosGroup/ToneMapping/tree/main/PBR_Neutral).

## Use
```wgsl
import { FILMIC_TONE_CURVES_HABLE_DEFAULT, FilmicToneCurvesHable, filmicToneCurvesHable, filmicToneCurvesPbrNeutral } from "./filmic-tone-curves.wgsl";
@group(0) @binding(1) var<uniform> curve: FilmicToneCurvesHable;
let display = filmicToneCurvesPbrNeutral(hdr * exposure);          // or, with your own parameters:
let filmic = filmicToneCurvesHable(hdr * exposure, curve);         // or FILMIC_TONE_CURVES_HABLE_DEFAULT
return vec4f(display, 1.0);                                        // draw into an -srgb target, or encode
```
```ts
import { filmicToneCurvesHableUniform } from "./filmic-tone-curves";
pass.set({ curve: filmicToneCurvesHableUniform({ whitePoint: 8 }) });
```
## Options
| Function | Parameter | What it changes |
| --- | --- | --- |
| `filmicToneCurvesReinhard` | none | Never reaches white: soft, a little flat. |
| `filmicToneCurvesReinhardExtended` | `white` | The input shown as white (1); values above it go past 1. |
| `filmicToneCurvesReinhardExtendedLuminance` | `white` | The same on brightness only: keeps colours, may leave 0..1. |
| `filmicToneCurvesHable` | `FilmicToneCurvesHable`, defaults from the post: white 11.2, exposure bias 2 | Toe, shoulder and white of a film-like curve. |
| `filmicToneCurvesPbrNeutral` | none | Keeps product colours true up to 0.76, then rolls highlights to white. |

## Keep in mind
- The curves take linear colour already multiplied by your exposure, and return linear display values: encode them as sRGB.
- Negative channels count as 0; the curves assume Rec. 709 primaries (sRGB's).
- Hable and extended Reinhard pass 1 above their white (`W / b`, 5.6 at the defaults, and `white`): saturate, or pick the white.
- `...Inverse` functions take display values 0..1 and give back the colour that maps to them (for colour grading, or to undo a curve on an image).
- The WGSL does not check its inputs: a `white` of 0 gives infinities. `filmicToneCurvesHableUniform` and the CPU twins (`...Cpu`) throw a `RangeError` naming the field.
- A few multiplications per pixel and one 32-byte uniform for Hable; no passes or textures.

## Check
```sh
pnpm exec vitest run apps/docs/registry/filmic-tone-curves
```
