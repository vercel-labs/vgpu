# boids

Move a school by letting each fish follow nearby fish and keep some space.
The rules follow [Reynolds (1987)](https://www.red3d.com/cwr/papers/1987/boids.html).

## Use
```ts
const flock = await createBoids(gpu, {positions, velocities, size: [48,27,5]});
flock.set({goal: [30,15,2], obstacle: [24,13,2,4]});
frame(gpu, f => {
  flock.encode(f, 1/60);
  arrows.set({positions: flock.positions, velocities: flock.velocities});
  f.pass(output, arrows);
});
```
## Options
| Name | Default | Meaning |
| --- | --- | --- |
| positions, velocities | required | Matching Float32Arrays of xyz plus padding, in world units and units/s. |
| size | required | World extents from zero, independent of radius; walls reflect motion. |
| radius | 1 | Cell width and neighbour reach. |
| maxSpeed | 3 | Speed limit in units/s. |
| goal | box centre | Point to chase. |
| obstacle | [0,0,0,0] | Sphere centre and radius; zero turns it off. |
| weights | 8, 2, 1, 0.6, 12 | Nonnegative separation, alignment, cohesion, goal and avoid gains; change any with `flock.set({weights:{goal:1}})`. |
## Resize and cleanup
```ts
flock.reset(); // restore the original points and velocities
flock.dispose(); // recreate to change count or box size
```
## Keep in mind
- Boids turn before contact, within maxSpeed × dt of a wall. A step is also limited to a quarter of each box dimension. Agents starting outside move back at their inward speed, not by snapping to the wall.
- Advance once per submitted frame with elapsed seconds in (0, 0.1]; cancelling loses the step.
- Read both buffers again after encoding because they swap each step.
- This variation uses a weighted sum and equal neighbour votes over a full sphere, with no acceleration budget or view cone.
- Agents can stall or touch; at 100k a gathered flock took about three times as long as a spread one.
## Check
`pnpm exec vitest run apps/docs/registry/boids`
