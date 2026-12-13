# msdf-text

Draw sharp type from a small offline atlas, even when enlarged.
It follows [Chlumský’s multi-channel distance fields](https://hdl.handle.net/10467/62770).

## Use
```wgsl
import { msdfCoverage } from "./msdf-text.wgsl";
let s = textureSample(atlas, linearSampler, uv);
let opacity = msdfCoverage(s.rgb, pixelsPerEm * 5.0 / 32.0);
```
```ts
import data from './atlas.json';
import { msdfLayout } from './msdf-text';
const quads = msdfLayout(data, 'A DANCER', 96);
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| size | 16 | Screen pixels per em. |
## Keep in mind
- `atlas.json` contains top-origin metrics and base64 `rgba` bytes for a linear, filtered texture, not sRGB.
- RGB keeps the corners sharp; compare the single distance in alpha on the left of the preview.
- Positions start at the first baseline and grow downwards; LF starts a line, not a shaping run.
- The sample covers space through Z (32–90); missing characters throw.
- Geist SemiBold and its outline fixture are under the SIL Open Font License (`OFL.txt`).
## Check
```sh
pnpm exec vitest run apps/docs/registry/msdf-text
```
