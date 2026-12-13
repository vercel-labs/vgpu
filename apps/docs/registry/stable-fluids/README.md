# stable-fluids

Move dye through a square of fluid whose opposite edges meet.
The solver follows [Stam (1999)](https://www.dgp.toronto.edu/public_user/stam/reality/Research/pdf/ns.pdf).

## Use
```ts
const fluid = await createStableFluids(gpu, {size: 256, initial});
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
| initial | zeros | Float32Array: x and y speed in cells/s, dye, padding; x runs fastest. |
| iterations | 40 | Pressure sweeps, 1 to 512. |
| viscosity | 0.1 | Velocity smoothing in cells²/s, over ten sweeps. |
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
- More pressure iterations reduce residual expansion at the cost of one dispatch each.
## Check
`pnpm exec vitest run apps/docs/registry/stable-fluids`
