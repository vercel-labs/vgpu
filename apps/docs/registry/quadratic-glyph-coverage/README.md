# quadratic-glyph-coverage

Draw a glyph straight from quadratic outlines without a texture atlas. Based on [Lengyel, 2017](https://jcgt.org/published/0006/02/02/paper.pdf).

## Use
```wgsl
import { glyphBand, glyphCoverageStart, glyphCoverageStep, glyphCoverage } from "./quadratic-glyph-coverage.wgsl";
// curves: array<vec2f>, bands: array<u32>, both read-only storage
var sum = glyphCoverageStart();
for (var axis = 0u; axis < 2u; axis++) {
  let h = glyphBand(p,view.bounds,view.count,axis);
  for (var i = 0u; i < bands[h+1u]; i++) {
    let j = 3u*bands[bands[h]+i];
    sum = glyphCoverageStep(sum,axis,p,vec2f(view.scale),curves[j],curves[j+1u],curves[j+2u]);
  }
}
let v = glyphCoverage(sum);
```
```ts
import { glyphBuffers } from './quadratic-glyph-coverage';
const { curves, bands, bounds, count } = glyphBuffers(outline);
```

## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `outline` | required | Closed contours in em, y up; each curve is `[x0,y0,cx,cy,x1,y1]`. |
| `count` | 16 | Bands per axis, from 1 to 16. |

## Keep in mind
- Reverse the winding for holes and use midpoint controls for lines.
- Upload both arrays once and pass the sample position in em and scale in pixels per em.
- A ¼ × ¼ pixel square tucked into a corner misses both rays: coverage is 0, not its area of 1/16.
- The demo’s Geist SemiBold subset is under SIL OFL 1.1 ([notice](demo/ofl.txt)).

## Check
`pnpm exec vitest run apps/docs/registry/quadratic-glyph-coverage`
