# Surface nets

Turn a binary volume into a smooth, indexed triangle mesh with one vertex per mixed cell.
[Gibson §3.1](https://merl.com/publications/docs/TR99-24.pdf) smooths linked cell centres within their cells; this is not scalar-interpolated positioning.

## Use
```ts
import { frame, storage } from 'vgpu';
import { createSurfaceNets } from './surface-nets';
const mask = storage(gpu, 27 * 4, 'read-write');
mask.write(Uint32Array.from({ length: 27 }, (_, i) => Number(i === 13)));
const net = await createSurfaceNets(gpu, { size: [3, 3, 3] });
frame(gpu, f => net.encode(f, mask));
await gpu.settled();
const count = new Uint32Array(await net.indexCount.read())[0]; // 36
net.dispose();
```

## Options
| Name | Default | Meaning |
| --- | --- | --- |
| `size` | required | Sample counts `[x,y,z]`, each at least 2; recreate to resize. |
| `iterations` | 4 | Smoothing sweeps (0–64); use `net.set({ iterations: 0 })` for cell centres. |

## Keep in mind
- Supply one u32 per sample, x fastest, zero outside and nonzero inside; threshold scalar data first.
- Pad with an outside layer for closed surfaces: edges without four cells produce no faces.
- Use only the first `vertexCount` vec4f positions (grid units, w=1) and `indexCount` u32 indices (outward winding), with counts in single-u32 buffers.
- Encode once per frame, keep the input separate, and call `dispose()` after the last use.
- Allow 104 bytes per cell plus scan scratch and input, up to 1,864,135 cells.

## Check
`pnpm registry:check surface-nets`
