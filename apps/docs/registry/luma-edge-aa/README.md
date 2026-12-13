# luma-edge-aa

Smooth stair steps in display-encoded colour with one full-screen pass. This follows the [2009 white paper by Timothy Lottes](https://developer.download.nvidia.com/assets/gamedev/files/sdk/11/FXAA_WhitePaper.pdf).

## Use
```wgsl
import { lumaEdgeAa } from "./luma-edge-aa.wgsl";
@group(0) @binding(0) var src: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  return lumaEdgeAa(src, vec2i(p.xy));
}
```
Or use the supplied pass:
```ts
import { createLumaEdgeAa } from './luma-edge-aa';
const aa = createLumaEdgeAa(gpu);
frame(gpu, f => aa.encode(f, input, output));
aa.dispose();
```
## Keep in mind
- Apply after tone mapping, with display values already encoded and no automatic colour conversion.
- Use separate matching targets in rgba8unorm, bgra8unorm or rgba16float.
- Red and green drive the edge search, so a pure blue edge goes untouched.
- Resize both targets yourself; the filter holds no image between frames.
## Check
`pnpm exec vitest run apps/docs/registry/luma-edge-aa`
