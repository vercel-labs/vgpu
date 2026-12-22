# Interactive Fluid

A dark field of blue and pink dye that swirls by itself and follows your pointer. It shows a grid fluid solver in compute shaders: move the velocity, add swirl, solve for pressure so the flow does not pile up, then move the dye.

## Run
```sh
npx vgpu registry pull example:fluid --out ./fluid
```

Live page: `/examples/fluid`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Move the pointer over the canvas (no press needed) | Stirs: adds velocity along the motion and dye whose colour follows its direction |
| Press and drag, or touch and drag | The same. A press without movement adds a small circular push; holding still after a drag keeps pushing with the last drag velocity until you release |

## How it works
Each fixed step of 1/60 s runs these compute passes in order (`simulation.ts` `stepFluid`); a frame runs up to 2 steps, then one display pass.
- `advect-velocity.wgsl` ("advect" = move values along the velocity field) traces each cell backwards, damps by 0.98, and adds the pointer and the two idle emitters.
- `curl.wgsl` measures rotation, then `vorticity.wgsl` adds a force that restores small swirls (vorticity confinement).
- `divergence.wgsl` measures how much each cell gains or loses flow, `pressure.wgsl` runs 3 Jacobi iterations on it (starting from the previous step's pressure times 0.8), and `project.wgsl` subtracts the pressure gradient from the velocity.
- `advect-dye.wgsl` moves the dye along the new velocity, fades it by 0.97, and adds the idle emitters' dye (blue, pink) and the pointer's.
- `display.wgsl` (render pass) maps the dye to colour with `1 - exp(-1.35 * dye)` and a vignette.

## Keep in mind
- Velocity and pressure live on a fixed 128 x 72 grid, dye on 512 x 288, as storage buffers (no float texture format needed). On a canvas that is not 16:9 the field is stretched. `DYE_SIZE` is written in both `simulation.ts` and `display.wgsl`, and the dispatch counts in `stepFluid` (16 x 9, 64 x 36 workgroups of 8 x 8) assume both sizes: change them together.
- Cost per step: 9 dispatches (8 on the velocity grid, 1 on the dye grid). A slow frame is capped at 1/30 s and 2 steps, so the simulation slows down instead of catching up; a hidden tab pauses it.
- The idle emitters move on fixed loops, dim to 15% for 1.5 s after your last input, then return to full strength over the next 1 s.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/fluid
```
