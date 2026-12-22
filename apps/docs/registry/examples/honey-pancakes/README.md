# Honey pancakes

A wobbling pour of honey lands on pancakes and spills onto a plate.
The scene turns moving drops into one surface that catches the window light.

## Run
Open `/examples/honey-pancakes` or mount `page.tsx` in the docs preview host. Pull: `npx vgpu registry pull example:honey-pancakes --out ./honey-pancakes`.

## Controls
| Control | Effect |
| --- | --- |
| Drag or left/right arrows | Steer the spout. Drops already falling keep their momentum. |
| Scroll or up/down arrows | Zoom. |
| Pour speed | Set to zero to stop pouring without freezing the drops. |
| Pause | Freeze or resume the pour. Reduced motion starts paused. |
| Clean stack | Remove the honey. Pause first to keep the stack clean. |

## How it works
- `passes/table.wgsl` draws the plate, pancakes and butter as the butter melts.
- `passes/pour.wgsl` releases drops at the spout and slows them against the stack.
- `passes/splat.wgsl` narrows the footprint of faster falls and overlaps drops on the sides.
- `scene.ts` builds triangles from the grid and `passes/honey.wgsl` shades them.
- `passes/resolve.wgsl` combines the honey and background with a soft focus falloff.

## Uses
`sph-fluid`, `implicit-viscosity`, `marching-cubes`, `thickness-translucency`.

## Keep in mind
- The spout moves in a small circle; implicit viscosity and contact friction shape the falling honey.
- The spout stops after 4,096 drops (about 49 seconds at default speed). Clean stack refills it.
- Request `maxStorageBuffersInVertexStage: 2`; the mesh reserves about 95 MiB for vertices.
- Call `scene.dispose()` when finished with a shared device.

## Check
```sh
pnpm registry:check honey-pancakes
```
