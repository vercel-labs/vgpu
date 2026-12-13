# Curl smoke

A stream of amber dust curls into blue smoke against a dark backdrop. A million particles follow a swirling velocity field without sending their positions back to the CPU.

## Run
Live page: `/examples/curl-smoke`.
The registry is not in the gallery download API yet, so `npx vgpu examples pull curl-smoke --out ./curl-smoke` is not available.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag or left/right arrows | Orbit the stream |
| Scroll or up/down arrows | Zoom |
| Curl strength | Change the sideways motion and restart on release |
| Pause / Restart | Freeze time or refill the stream |

## How it works
- `passes/advect.wgsl` moves particles and marks those younger than six seconds.
- `scene.ts` scans the marks to give each survivor a slot.
- `passes/compact.wgsl` packs survivors and fills the remaining slots with new particles.
- `passes/dust.wgsl` adds soft discs to a floating-point image, colouring them by age and depth.
- `passes/resolve.wgsl` compresses bright areas before display.

## Uses
`curl-noise`, `pcg-hash`, `blelloch-scan`, `oklab-color`.

## Keep in mind
- The vertex shader reads one storage buffer. Request `maxStorageBuffersInVertexStage: 1` at device creation.
- The two particle buffers and two index buffers use 40 MiB before scratch space and the image.
- Restart estimates six seconds of history in 20 steps. The first frame costs more and can look more spread out.
- Each frame advances by at most 50 ms. Reduced motion starts paused.

## Check
```sh
pnpm exec vitest run apps/docs/registry/curl-smoke
```
