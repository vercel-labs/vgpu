# Batch Rendering

A 16 x 16 x 16 cube of small cubes, pyramids, octahedra and icosahedra in cyan, magenta and amber, seen from a camera that circles it slowly until you drag it. It shows four draws packed into one vertex buffer and recorded once as a render bundle (a list of draw commands the GPU can replay every frame).

## Run
```sh
npx vgpu registry pull example:batch-rendering --out ./batch-rendering
```

Live page: `/examples/batch-rendering`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag | Orbit around the cube; the slow circling stops and resumes a few seconds after you let go |
| Wheel or pinch | Move closer or further |
| Arrow keys, + and - | Orbit and zoom when the canvas has focus |

## How it works
- At setup, `scene-pipeline.ts` builds all 4,096 shapes on the CPU and packs them into one vertex buffer, grouped by shape.
- `geo.slice` splits that buffer into four ranges, one per shape, and each range gets its own draw with `scene.wgsl`.
- The four draws are compiled, then recorded once into a render bundle with `bundle`.
- `orbit-controls.ts` turns pointer input into a goal `orbitRig` and eases a second rig toward it with `smoothRig`.
- Each frame updates only the camera matrix (`camera.ts`) from that rig, then replays the bundle into an offscreen target with depth.
- `blit.wgsl` copies that target to the canvas.

## Keep in mind
- Every shape has its own vertices; there is no instancing. Changing the grid means rebuilding the buffer and recording the bundle again.
- The bundle is tied to its target's formats. On resize the renderer makes a new target of the same formats and keeps the bundle.
- The canvas renders at the device pixel ratio clamped to 1 to 2.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/batch-rendering
```
