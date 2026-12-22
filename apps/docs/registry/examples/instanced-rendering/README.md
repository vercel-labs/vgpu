# Instanced Rendering

A large cube of small coloured cubes, each spinning on its own axes, seen from a camera that circles slowly. It shows instancing: one cube mesh drawn 125,000 times (or a million) in a single draw call, with a second vertex buffer that gives each copy its position, colour and seed.

## Run
```sh
npx vgpu registry pull example:instanced-rendering --out ./instanced-rendering
```

Live page: `/examples/instanced-rendering`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag | Orbit around the grid; the slow circling stops and resumes a few seconds after you let go |
| Wheel or pinch | Move closer or further |
| Arrow keys, + and - | Orbit and zoom when the canvas has focus |
| Instances | 50³ (125,000, the default) or 100³ (1,000,000, a stress test) |

## How it works
- `scene-pipeline.ts` builds one geometry with two vertex buffers: the 36 vertices of a cube, and one record per instance (position, colour, seed) stepped once per instance.
- It compiles one draw of `scene.wgsl` and records it into a render bundle.
- In `scene.wgsl`, the vertex shader rotates each cube by an angle and two axes derived from its seed and the time, then moves it to its grid position.
- `orbit-controls.ts` turns pointer input into a goal `orbitRig` and eases a second rig toward it with `smoothRig`; the camera distance is in units of the grid size, so the framing holds at either count.
- Each frame sets the time and camera, replays the bundle into an offscreen target with depth, and `blit.wgsl` copies it to the canvas.

## Keep in mind
- All animation is in the vertex shader; the instance buffer is written once and never updated.
- Changing Instances or the canvas size builds a new geometry, target and bundle, then swaps them in.
- The million-cube option draws 36 million vertices a frame; the panel labels it a stress test.
- The canvas renders at the device pixel ratio clamped to 1 to 2. The panel uses `lil-gui`.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/instanced-rendering
```
