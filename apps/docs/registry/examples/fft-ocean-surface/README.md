# FFT ocean surface

An open sea under a low sun that you orbit with the pointer. It shows wave heights computed on the GPU by an inverse FFT (fast Fourier transform) of a wind-driven wave spectrum, drawn as a displaced grid with foam and sky reflection.

## Run
This scene is archived for v1 downloads. Its original preview is `/preview/fft-ocean-surface`.
`/examples/fft-ocean-surface` now redirects to `/examples/realistic-ocean`.
Replace the retired `npx vgpu registry pull example:fft-ocean-surface` command with
`npx vgpu registry pull example:realistic-ocean --out ./realistic-ocean`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag (left button or one touch) | Orbits the camera; pitch is limited to -0.05 to 1.35 rad |
| Wheel | Zooms; distance is limited to 20 to 700 |
| Waves: wind speed, wind angle, amplitude, patch size (m) | Rebuilds the wave spectrum |
| Look: height, choppiness, foam | Vertical scale, horizontal scale, foam threshold (higher means more foam) |
| Sun: elevation, azimuth | Sun direction in the sky, the reflection and the glint |
| Sim: speed, auto-rotate, rotate speed | Animation speed; slow automatic orbit and its rate |

## How it works
- Setup, and again on every Waves change: `spectrum-init.wgsl` fills a 256 x 256 buffer with the starting wave spectrum (a Phillips spectrum, random amplitudes from an integer hash). `scene.ts` dispatches it.
- Each frame, `spectrum-update.wgsl` advances every wave to the current time and writes three spectra: height, x and z displacement.
- `fft-row.wgsl` then `fft-col.wgsl` run a 256-point inverse FFT per row, then per column, in workgroup memory (`fft-core.wgsl`). The column pass writes the displacement buffer.
- `bake.wgsl` (a full-screen draw) copies that buffer into a 256 x 256 `rgba16float` texture, so the vertex shader can sample it.
- Scene pass into an HDR target: `skydome.wgsl`, then `ocean-surface.wgsl`, a 512 x 512 cell grid (1,572,864 vertices). Normals come from texture differences, foam from where the displacement folds over itself, reflection from `sky.wgsl`.
- `composite.wgsl` tone-maps the HDR target (ACES, exposure 0.62), adds slight contrast, a warm tint and a vignette, and writes the canvas.

## Keep in mind
- `fft-row.wgsl` binds 6 storage buffers in one compute stage, so the device needs `maxStorageBuffersPerShaderStage` of at least 6 (the WebGPU default is 8).
- Each frame: 3 compute dispatches, 1 bake draw, 1 scene pass, 1 composite pass. The HDR target matches the canvas size (device pixel ratio up to 2).
- A Waves change allocates a new spectrum buffer and runs `spectrum-init.wgsl` again; Look and Sun only change uniforms.
- The grid covers 1000 m and repeats the patch, so a small patch size makes the repeat visible.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/fft-ocean-surface
```
