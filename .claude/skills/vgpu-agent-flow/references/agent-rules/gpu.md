# GPU rules for all vgpu code

- CI (docker-gpu) runs WebGPU in compatibility mode on Mesa. Keep shaders compat-safe: no `textureLoad` on depth textures; bind depth attachments as unfilterable `texture_2d<f32>` to read them; use integer hashes (pcg) instead of `fract(sin(x) * k)`, because sine-based hashes differ across GPUs.
- Mock-adapter tests do not stand in for native GPU output tests.
- Never hardcode a canvas format (`bgra8unorm`); use `navigator.gpu.getPreferredCanvasFormat()` or `surface.format`.
- Render to surfaces through `frame()` / `frameLoop()`. Pipeline compilation, constructor target prewarming, and bundle recording may use a live Surface outside a frame without acquiring its presentation texture; actual Surface rendering still requires a frame.
