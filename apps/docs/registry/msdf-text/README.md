# msdf-text

Draw sharp type from a small offline atlas, even when enlarged.
It follows [Chlumský’s multi-channel distance fields](https://hdl.handle.net/10467/62770).

## Use
```wgsl
import { msdfCoverage, msdfScreenPxRange } from "./msdf-text.wgsl";
let s = textureSample(atlas, linearSampler, uv);
let span = msdfScreenPxRange(uv, vec2f(textureDimensions(atlas)), settings.distanceRange);
let opacity = msdfCoverage(s.rgb, span);
```
```ts
import data from './atlas.json';
import { msdfAtlasTexture } from './atlas-texture';
import { msdfLayout, msdfMeasure } from './msdf-text';
const { atlas, linearSampler } = msdfAtlasTexture(gpu, data);
const settings = { distanceRange: data.atlas.distanceRange };
const widths = msdfMeasure(data, 'A DANCER', 96);
const quads = msdfLayout(data, 'A DANCER', 96);
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| size | 16 | Screen pixels per em. |
## Keep in mind
- `atlas.json` contains top-origin metrics and base64 `rgba` bytes for a linear, filtered texture, not sRGB; release it with `atlas.destroy()`.
- RGB keeps the corners sharp; compare the single distance in alpha on the left of the preview.
- Positions start at the first baseline and grow downwards; LF, CR and CRLF start a new line.
- The sample covers space through Z (32–90); missing characters throw and this sample has no kerning pairs.
- Geist SemiBold and its outline fixture are under the SIL Open Font License (`OFL.txt`).
## Check
```sh
pnpm exec vitest run apps/docs/registry/msdf-text
```
