# Clipping

A turning blue sphere with its top cut away by a plane that moves up and down, showing an orange cross-section with a grid. It shows clipping with one signed-distance test in the fragment shader, plus a disk fitted to the cut so the sphere does not look hollow.

## Run
```sh
npx vgpu registry pull example:clipping --out ./clipping
```

Live page: `/examples/clipping`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag | Orbit around the sphere; the sphere keeps turning on its own |
| Wheel or pinch | Move closer or further |
| Arrow keys, + and - | Orbit and zoom when the canvas has focus |

## How it works
- `scene.ts` makes two meshes with `vgpu/scene`: a flat-shaded icosphere for the body and a disk for the cap. Both use `clipped.wgsl`.
- Each frame, `scene.ts` moves the cut height up and down over time and passes it to both draws.
- Body: the fragment shader discards every point above the cut height, and paints a thin orange band where it meets the cut.
- Cap: the vertex shader scales the disk to the size of the sphere at the cut height and places it there, so it fills the opening.
- One render pass draws the body, then the cap (`renderScene`).
- `orbit-controls.ts` turns pointer input into a goal `orbitRig` and eases a second rig toward it with `smoothRig`; `scene.ts` builds the view from that rig.

## Keep in mind
- There is no depth buffer. Back faces are culled and the cap is drawn after the body, which is enough for one convex shape; a scene with more objects needs depth.
- The cap formula assumes a unit sphere. Another mesh needs its own cross-section.
- The canvas renders at the device pixel ratio clamped to 1 to 2.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/clipping
```
