# Fish tank

A school of goldfish turns beside a stream pouring from a filter.

## Run
Open `/examples/fish-tank`. Drag or press left and right to pan, and scroll or press up and down to zoom.
Use Pause to inspect a frame or Restart to restore the stream and school.

## How it works
- `boids` moves each fish and turns its fins and body along its velocity.
- `sph-fluid` advances the inlet in small steps, returning drops from the bottom to the filter.
- `marching-cubes` meshes the inlet density grid and draws it without a CPU readback.

## Keep in mind

- Request `maxStorageBuffersInVertexStage: 2` when creating the device.
- Pass elapsed seconds, or zero to freeze both simulations and move the camera.
- The fish steer around the inlet rather than sampling the water velocity.
- `tank.reset()` restores the first frame; `tank.dispose()` releases the scene.

## Check

```sh
pnpm registry:check fish-tank
```
