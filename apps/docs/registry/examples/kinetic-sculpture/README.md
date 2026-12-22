# Kinetic Sculpture

A hanging brass mobile of rods and coloured pendants sways above a studio plinth and casts soft shadows on it. It shows a scene graph from `vgpu/scene`: nested groups move the parts, and each part's world matrix feeds an instance buffer drawn by one instanced draw per mesh.

## Run
```sh
npx vgpu registry pull example:kinetic-sculpture --out ./kinetic-sculpture
```

Live page: `/examples/kinetic-sculpture`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag on the canvas | Orbits the camera |
| Mouse wheel or pinch; arrow keys and + / - when the canvas has focus | Zooms, and orbits with the arrows |
| Speed, Swing | How fast and how far the mobile sways |
| Levels | Arm levels, 2 to 5 (2^levels pendants); rebuilds the mobile |
| Root angle | Turns the whole mobile, -180 to 180 degrees |
| Pause / Resume, Reset | Stops the sway; Reset returns to the start pose, angle and camera |

## How it works
- `scene.ts` builds the mobile as nested `group` nodes: root, arms, pendants and rings. Each visible part is an instance bound to its node's world matrix.
- Each frame, `poseMobile` sets every node's local rotation from the time, then the renderer uploads the instance data (`pipeline.ts`).
- Shadow pass: `shadow.wgsl` draws the four meshes (box, cylinder, sphere, torus) into a 2048 x 2048 depth map from the key light.
- Scene pass into a multisampled target: `backdrop.wgsl` draws the wall and floor, then `sculpture.wgsl` draws each mesh instanced, both using the shadow map (`studio.wgsl`).
- `present.wgsl` adds a vignette and a light dither, and writes the canvas.

## Keep in mind
- Each extra level doubles the pendants, so Levels 5 has 32.
- With reduced motion on, Speed and Swing start lower; the mobile still moves.
- The panel uses `lil-gui` and starts closed on narrow screens.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/kinetic-sculpture
```
