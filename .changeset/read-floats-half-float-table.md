---
"@vgpu/core": patch
---

## Summary

`Texture.readFloats` decodes `r16float`, `rg16float`, and `rgba16float` data with a lookup table instead of converting each half float in JavaScript, which cuts the decode of a 256 x 256 `rgba16float` texture from about 4.9 ms to a fraction of a millisecond. The returned `Float32Array` holds the same values as before for every input.

## Migration

None: `readFloats` keeps its signature and returns the same values for every format; only the time spent decoding changes.
