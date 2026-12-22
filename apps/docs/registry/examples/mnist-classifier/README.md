# MNIST Classifier

A square to draw a digit in, and a bar chart beside it with the model's confidence for each digit, 0 to 9. It shows a small digit model running in ONNX Runtime Web on WebGPU, with its output scores drawn by a vgpu shader straight from the GPU buffer, never read back to the CPU.

## Run
```sh
npx vgpu registry pull example:mnist-classifier --out ./mnist-classifier
```

Live page: `/examples/mnist-classifier`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Draw on the left canvas | Paints the digit; the chart updates as you draw |
| Clear | Empties the drawing |

## How it works
- `ort-webgpu.ts` loads ONNX Runtime Web on WebGPU and creates the vgpu device from its device, so both can use the same buffers.
- While you draw, `ort-runtime.ts` runs the model at most every 120 ms, and once more when you lift the pointer.
- `preprocess.ts` crops the drawing to its ink, scales it into a 20 px box, centres it by mass in a 28 x 28 image, as the model expects.
- The model writes 10 scores (logits) to a GPU buffer. `ort-webgpu.ts` wraps it with `wrapBuffer` instead of copying it.
- `visualize.wgsl` turns the scores into probabilities (softmax) and draws the bars, all on the GPU (`renderer.ts`).

## Keep in mind
- The model is `/models/mnist/mnist-12.onnx`, and the runtime's WASM files come from `/ort/`; a pulled copy must serve both.
- The drawing surface is 280 x 280 and is reduced to 28 x 28 before the model sees it.
- The chart is redrawn only when there is a new result; there is no frame loop.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/mnist-classifier
```
