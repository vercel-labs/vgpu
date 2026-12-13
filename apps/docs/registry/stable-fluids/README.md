# stable-fluids

Move dye through a square of fluid whose opposite edges meet.
The solver follows [Stam (1999)](https://www.dgp.toronto.edu/public_user/stam/reality/Research/pdf/ns.pdf).

## Use
```ts
const fluid = await createStableFluids(gpu, {size: 256, initial});
fluid.splat({position:[32,48], radius:5, force:[2,0], dye:1});
frame(gpu, f => {
  fluid.encode(f, 1/60);
  view.set({field: fluid.state});
  f.pass(output, view);
});
```
## Options
| Name | Default | Meaning |
| --- | --- | --- |
| size | required | Cells per side, 4 to 2048. |
| initial | zeros | Float32Array, x fastest: u at (x+½,y), v at (x,y+½) in cells/s, dye at (x,y), padding. |
| iterations | 40 | Pressure sweeps on the coarsest grid, 1 to 512. |
| cycles | 3 | Multigrid cycles, 1 to 8; each uses three smoothing sweeps before and after coarse correction. |
| viscosity | 0.1 | Velocity smoothing in cells²/s. |
| diffusionIterations | automatic | 10–512 sweeps based on viscosity × dt, or set 1–512. |
| confinement | 0 | Strength of the extra swirl in cells/s. |
## Resize and cleanup
```ts
fluid.reset(); // restore initial values
fluid.dispose(); // recreate to change size
```
## Keep in mind
- Call once per submitted frame with elapsed seconds in (0, 0.1].
- Change viscosity or confinement with `fluid.set({viscosity: 1})`.
- Interpolation softens detail and can change the amount of dye in a varying flow.
- The last splat before a step adds a Gaussian velocity and dye impulse; its position and radius are in cells.
- Increase cycles to reduce divergence; very large viscosity × dt may need smaller steps even at the sweep cap.
## Check
`pnpm exec vitest run apps/docs/registry/stable-fluids`
