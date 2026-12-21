# octahedral-encoding

Store a direction as two signed coordinates and recover it as a unit vector.
The mapping follows [Cigolle et al. (2014)](https://jcgt.org/published/0003/02/01/paper.pdf).

## Use
```wgsl
import { octEncodePrecise, octDecode, octWrap } from "./octahedral-encoding.wgsl";
let packedNormal = octEncodePrecise(normal, 8u);
let direction = octDecode(packedNormal);
```
For a square sphere map, `texel` is a signed filter tap, possibly one pixel outside. Wrap its centre in signed coordinates, not UVs:
```wgsl
let size = vec2f(textureDimensions(map, 0));
let p = (vec2f(texel) + 0.5) / size * 2.0 - 1.0;
let wrapped = vec2i(floor((octWrap(p) + 1.0) * 0.5 * size));
let value = textureLoad(map, wrapped, 0);
```

## Keep in mind
- Use signed normalised storage with 8 or 12 bits per coordinate; other bit counts select 8 in WGSL and throw in TypeScript.
- Use `octEncode` before ordinary rounding, or `octEncodePrecise` to test four nearby points before storing one.
- Both paths use the same decoder; a zero vector maps to the centre (+Z).
- Supply unit vectors: TypeScript rejects components outside [−1,1], whereas the shader divides by the sum of absolute components.
- Wrap each filter tap before fetching, not the filtered result.

## Check
```sh
pnpm exec vitest run apps/docs/registry/octahedral-encoding
```
