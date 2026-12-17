# Implicit viscosity

Slow relative motion in thick particle fluids without taking tiny steps for drag.
This uses the viscosity solve from [Weiler et al. (2018)](https://dankoschier.github.io/resources/papers/WKBB18.pdf).

## Use
```ts
import { createSphFluid } from '../sph-fluid/sph-fluid';
import { createImplicitViscosity } from './implicit-viscosity';
const fluid = await createSphFluid(gpu, {
  positions: new Float32Array([2, 3, 2, 0, 2.4, 3, 2, 0]),
  velocities: new Float32Array([1, 0, 0, 0, -1, 0, 0, 0]),
  size: [5, 5, 5], viscosity: 38, viscositySolver: createImplicitViscosity,
});
fluid.encode(frame, 1 / 120);
```

## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `viscosity` | 0.3 | Dynamic viscosity on the fluid; change with `fluid.set({ viscosity })` |
| `iterations` | 8 | More passes reduce solve error; use `viscositySolver: (g, inputs) => createImplicitViscosity(g, inputs, { iterations: 12 })` (1–128) |

## Keep in mind
- Pressure and collisions still need small steps; this is not an incompressibility solver.
- The solver adds 128 bytes per particle plus 16 bytes and runs 3 dispatches plus 5 per iteration.
- Keep the factory result to call `await solver.residual()` after submission for the last step’s relative residual.
- On an Apple M5 Max the 2,397-slot pour (including parked drops) at 1/120 s and 8 iterations took 0.92 ms per solve with relative residual 0.00189 (medians over steps 31–150).
- Call `fluid.dispose()` to release both the fluid and its solver.

## Check
```sh
pnpm registry:check implicit-viscosity
```
