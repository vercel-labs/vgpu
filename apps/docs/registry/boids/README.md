# boids

Move a school by letting each fish follow nearby fish and keep some space.
The rules follow [Reynolds (1987)](https://www.red3d.com/cwr/papers/1987/boids.html).

## Use
```ts
const flock = await createBoids(gpu, {positions, velocities, dimensions: [48,27,5]});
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
| dimensions | required | Cell counts from zero along each axis; walls reflect motion. |
| radius | 1 | Cell width and neighbour reach. |
| maxSpeed | 3 | Speed limit in units/s. |
| goal | box centre | Point to chase. |
| obstacle | [0,0,0,0] | Sphere centre and radius; zero turns it off. |
## Resize and cleanup
```ts
flock.reset(); // restore the original points and velocities
flock.dispose(); // recreate to change count or box size
```
## Keep in mind
- Advance once per submitted frame with elapsed seconds in (0, 0.1]; cancelling loses the step.
- Read both buffers again after encoding because they swap each step.
- Avoidance steers rather than enforcing contact; dense groups take longer to update.
## Check
`pnpm exec vitest run apps/docs/registry/boids`
