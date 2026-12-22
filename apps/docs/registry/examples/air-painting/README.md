# Air Painting

Your mirrored camera feed behind frosted glass; moving a hand wipes the fog away, and it slowly comes back. It shows two hand-tracking models running on the same GPU device as the drawing, with their inputs and outputs kept in GPU buffers.

## Run
```sh
npx vgpu registry pull example:air-painting --out ./air-painting
```

Live page: `/examples/air-painting`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Enable camera | Asks for the front camera and starts tracking |
| Move one or both hands in view | Wipes the fog around the knuckles of each hand |
| Stop camera | Stops the camera and the tracking |
| Clear | Fogs the whole glass again |

## How it works
- `ort-webgpu.ts` loads ONNX Runtime Web on WebGPU and creates the vgpu device from its device, so both share buffers (`ort-runtime.ts` builds the sessions).
- Each inference crops the camera frame into the model input buffers with `hand-crop.wgsl`. A palm detector looks for new hands only while fewer than two are tracked (`hand-tracker.ts`).
- The landmark model then runs once per tracked hand, at most two, and leaves its 21 points in a GPU buffer.
- `hand.wgsl` smooths each hand into a brush and places the next crop. `paint.wgsl` stamps the brushes into a 960 x 540 mask and lets it fade.
- Each display frame, `frost.wgsl` blurs the camera image twice (horizontal, then vertical), and `composite.wgsl` mixes the sharp and frosted images through the mask (`visual-pipeline.ts`).

## Keep in mind
- Needs camera permission. The camera is requested at 1280 x 720, front-facing.
- The page fetches the two hand models from `/models/` and the runtime's WASM files from `/ort/`. A pulled copy must serve both.
- One inference runs at a time; newer frames replace a waiting one (`inference-scheduler.ts`), so tracking rate depends on the GPU.
- A wiped area fades back to fog over several seconds.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/air-painting
```
