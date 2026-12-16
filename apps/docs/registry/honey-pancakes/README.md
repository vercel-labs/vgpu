# Honey pancakes

A rope of honey coils on pancakes and spills onto a plate.
The scene turns moving drops into one surface that catches the window light.

## Run
Open `/examples/honey-pancakes` or mount `page.tsx` in the docs preview host.

## Controls
| Control | Effect |
| --- | --- |
| Drag or left/right arrows | Move the stream while pouring. |
| Scroll or up/down arrows | Zoom. |
| Pour speed | Change how quickly the honey arrives. |
| Pause | Freeze or resume the pour. Reduced motion starts paused. |
| Clean stack | Remove the honey. Pause first to keep the stack clean. |

## How it works
- `passes/table.wgsl` draws the plate, pancakes and butter as the butter melts.
- `passes/pour.wgsl` releases drops from a guided coil and slows them against the stack.
- `passes/splat.wgsl` spreads each drop over a grid, wider on flat surfaces.
- `scene.ts` builds triangles from the grid and `passes/honey.wgsl` shades them.
- `passes/resolve.wgsl` combines the honey and background with a soft focus falloff.

## Uses
`sph-fluid`, `marching-cubes`, `thickness-translucency`.

## Keep in mind
- The coil and spill paths are directed, not a simulation of rope buckling.
- The oldest drops return to the spout to keep the particle count bounded.
- Request `maxStorageBuffersInVertexStage: 2`; the mesh reserves about 95 MiB for vertices.
- Call `scene.dispose()` when finished with a shared device.

## Check
```sh
pnpm registry:check honey-pancakes
```
