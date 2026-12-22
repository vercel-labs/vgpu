# Marble Machine

Glossy striped marbles roll down wooden ramps and pile up in a felt tray, with soft shadows under every part. It shows a physics engine (`cannon-es`) on the CPU at a fixed time step, feeding `vgpu/scene` instance buffers that draw every body in a few instanced draws.

## Run
```sh
npx vgpu registry pull example:marble-machine --out ./marble-machine
```

Live page: `/examples/marble-machine`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag on the canvas; wheel or pinch | Orbits the camera; zooms |
| Tap the canvas, or Enter | Releases one marble |
| Release marble, Release 8 marbles (B) | Drops one marble, or eight in a row |
| Auto release | Drops a marble every 1.6 s |
| Paused (Space), Step 1/60 s (.) | Stops the physics; advances it by one frame while paused |
| Gravity ×, Bounce | Gravity from 0.4 to 1.6 times; how much marbles bounce, 0 to 0.7 |
| Camera | Machine (the whole run) or Follow marble |
| Reset (R); Home or 0 | Restarts the run; resets the view |

## How it works
- `machine.ts` describes the ramps and tray, and `simulation.ts` builds them as `cannon-es` bodies and steps the world in fixed 1/120 s steps.
- `scene.ts` binds each part and marble to an instance in one of three collections: parts, trims and marbles.
- Each frame, after the physics steps, the instance data is uploaded (`pipeline.ts`).
- Shadow pass: `shadow.wgsl` draws every instance into a 2048 x 2048 depth map from the key light.
- Scene pass into a multisampled target: `backdrop.wgsl`, then `solids.wgsl` for the wood and felt and `marbles.wgsl` for the marbles. `present.wgsl` writes the canvas.

## Keep in mind
- At most 40 marbles are in play: past that, the oldest shrinks away and leaves.
- A slow frame runs at most 6 physics steps, so the machine slows down instead of jumping.
- Releases come from a seeded random sequence, so a run and a reset replay the same way on one browser.
- The panel uses `lil-gui`.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/marble-machine
```
