# octahedral-encoding

Store a direction as two signed coordinates and recover it as a unit vector.
The mapping follows [Cigolle et al. (2014)](https://jcgt.org/published/0003/02/01/paper.pdf).

## Use
```wgsl
import { octEncodePrecise, octDecode, octWrap } from "./octahedral-encoding.wgsl";
let packedNormal = octEncodePrecise(normal, 8u);
let direction = octDecode(octWrap(packedNormal + tapOffset));
```

## Keep in mind
- Use signed normalised storage with 8 or 12 bits per coordinate.
- Use `octEncode` before ordinary rounding, or `octEncodePrecise` to test four nearby points before storing one.
- Both paths use the same decoder; a zero vector maps to the centre (+Z).
- Wrap each filter tap before fetching, not the filtered result.

## Check
```sh
pnpm exec vitest run apps/docs/registry/octahedral-encoding
```
