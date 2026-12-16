# Tonal art map hatching

Draw ink strokes that follow a surface and build up in shadow.
Based on [Real-Time Hatching](https://hhoppe.com/hatching.pdf) by Praun, Hoppe, Webb and Finkelstein.

## Use

```wgsl
import { tonalArtMapWeights, tonalArtMapBlend } from "./hatching.wgsl";
// In your fragment shader, with a repeating sampler and the array texture below:
var ink: array<f32, 6>;
for (var i = 0; i < 6; i++) {
  ink[i] = textureSample(atlas, tile, st, i).r;
}
let paper = tonalArtMapBlend(tonalArtMapWeights(tone), ink);
```

```ts
import { buildTonalArtMap } from './hatching';
const map = buildTonalArtMap({ tones: 6, levels: 4, strokes: 12 });
```

## Options

| Name | Default | What it changes |
| --- | --- | --- |
| tones | 6 | Ink layers (1–6); use six with the shader above. |
| levels | 4 | Resolutions (1–5), doubling from 32 pixels to 256 by default. |
| strokes | 12 | Candidates per mark (1–64); more gives more even spacing at a higher build cost. |

## Keep in mind

- Upload each `map[mip].layers[i]` to layer `i` of an `r8unorm` array, largest first, as in `demo/picture.ts`.
- Use surface coordinates and repeat with linear filtering between levels; choose the range to cover your zoom.
- Set `tone` from 0 for blank paper to 1 for deepest shadow; `paper` returns brightness.
- Build once, not per frame; invalid counts throw `RangeError`.

## Check

`pnpm registry:check tonal-art-map-hatching`
