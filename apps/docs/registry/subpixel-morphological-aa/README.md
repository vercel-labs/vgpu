# subpixel-morphological-aa

Detect edges and blend their two sides by estimated pixel coverage. This follows [Jimenez et al. (2012)](https://www.iryoku.com/smaa/downloads/SMAA-Enhanced-Subpixel-Morphological-Antialiasing.pdf).

## Use
```ts
import { createSubpixelMorphologicalAa } from './subpixel-morphological-aa';
const aa = createSubpixelMorphologicalAa(gpu, { size: input.size });
frame(gpu, f => aa.encode(f, input, output));
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| size | required | Width and height in pixels for both intermediate images. |
## Resize and cleanup
```ts
aa.resize(input.size); // after resizing both images
aa.dispose(); // after submission
```
## Keep in mind
- Pass distinct matching targets with display values in rgba8unorm, bgra8unorm or rgba16float.
- Three passes use eight bytes per pixel plus 180224 bytes for the tables.
- This single-sample variant cannot restore a feature that missed every pixel.
- Keep the MIT notice in `tables.ts` with the [area and search data](https://github.com/iryoku/smaa/tree/71c806a838bdd7d517df19192a20f0c61b3ca29d/Textures).
## Check
`pnpm exec vitest run apps/docs/registry/subpixel-morphological-aa`
