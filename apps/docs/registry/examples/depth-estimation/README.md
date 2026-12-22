# Depth Estimation

A photo or your webcam on the left and its estimated depth on the right in grayscale, near in light and far in dark. It shows a depth model running in ONNX Runtime Web on WebGPU, with its output read by a vgpu shader straight from the GPU buffer it was written to.

## Run
```sh
npx vgpu registry pull example:depth-estimation --out ./depth-estimation
```

Live page: `/examples/depth-estimation`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Model | One of three depth models (about 5, 64 and 95 MiB); the smallest is the default |
| Source | The bundled photo, or the camera |
| Status | Read-only: loading progress, then the time of the last inference |

## How it works
- `ort-webgpu.ts` loads ONNX Runtime Web on WebGPU and creates the vgpu device from its device, so both can use the same buffers.
- `renderer.ts` `preprocessDepthSource` crops the image to the model's input size on a 2D canvas and turns it into the input tensor.
- The model runs and keeps its output on the GPU. `ort-webgpu.ts` wraps that buffer with `wrapBuffer` instead of copying it.
- For the two models without a fixed depth range, `reduce-range.wgsl` (compute) finds the nearest and farthest values first.
- `side-by-side.wgsl` draws the input on the left and the shaded depth on the right.

## Keep in mind
- The models are not in git. The docs build stages them into `/models/depth/` (`scripts/prepare-depth-models.mjs`), and the runtime's WASM files into `/ort/`; a pulled copy must serve both.
- The photo is processed once. The camera runs one inference at a time, at most one every 500 ms (`scheduling.ts`).
- There is no frame loop: the canvas is redrawn when a result arrives or the canvas resizes.
- The camera needs permission.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/depth-estimation
```
