# SPH fluid

Simulate splashing particles in a box and draw them from their position and velocity buffers.
This follows [Müller, Charypar and Gross (2003)](https://matthias-research.github.io/pages/publications/sca03.pdf).

## Use
```ts
import { createSphFluid } from './sph-fluid';
const positions = new Float32Array([2, 3, 2, 0, 2.4, 3, 2, 0]);
const fluid = await createSphFluid(gpu, { positions, size: [5, 5, 5] });
fluid.encode(frame, 1 / 120); // inside your frame, before drawing fluid.positions
```

## Options
| Name | Default | What it changes |
| --- | --- | --- |
| positions, velocities | required, zero | Float32Array records (x, y, z, unused) in world units and units/s |
| size | required | Positive box extents from the origin, Y up |
| radius | 1 | Distance over which particles interact |
| mass, restDensity | 1, 8 | Mass per particle and density above which particles repel |
| stiffness, viscosity | 40, 0.3 | Resistance to compression and relative motion |
| gravity, restitution | [0, −9.81, 0], 0.3 | Acceleration and fraction of normal speed retained on bounce |
| viscositySolver | none | Optional factory replacing explicit drag, e.g. `createImplicitViscosity`; the fluid disposes it |

## Keep in mind
- After either viscosity path, each speed component is capped at min(radius, axis size)/(4 dt). In that quarter-radius or narrower wall band, only outward motion bounces. Outside starts return at their inward speed, without snapping.
- Start half a radius apart and take small steps in seconds; split long frames, especially at high stiffness.
- Change the gravity, restitution, stiffness and viscosity with `fluid.set({...})`; `fluid.reset()` between frames restores the initial particles but keeps those settings.
- `fluid.densities` holds one float per particle from before the last integration, or zeros after reset.
- By default each step rebuilds the spatial hash grid and runs three dispatches with 52 extra GPU bytes per particle (up to 8,388,480 particles and 16,776,960 cells).
- Call `fluid.dispose()` when finished; resizing the canvas does not change the box.

## Check
```sh
pnpm registry:check sph-fluid
```
