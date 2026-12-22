# Slime creature

A little slime separates around a tall peg, joins again and hops over a low one. Point to take over or slice it into two creatures that hop back together.

## Run
Open `/examples/slime-creature` or mount `page.tsx` in the docs preview host. Pull: `npx vgpu registry pull example:slime-creature --out ./slime-creature`.

## Controls
| Control | Effect |
| --- | --- |
| Pointer, tap or arrow keys | Steer across the tabletop. |
| Drag | Cut bonds along the stroke from press to release. |
| Slice or S | Cut through the center without dragging. |
| Pause or Space | Freeze or resume. Reduced motion starts paused. |
| Reset or R | Return the particles to their starting positions. |

## How it works
- Neighboring particles push apart under compression and stretch like [damped springs](https://www.cs.cmu.edu/~baraff/pbm/particles.pdf).
- A cut breaks the springs across it. Each disconnected half steers away, then [steers toward the other](https://red3d.com/cwr/papers/1999/gdc99steer.pdf).
- The body crouches by shortening its springs. Only particles touching the table or a peg can push off or brake. Momentum carries the hop.
- The renderer builds triangles from particle density. Light bends through the gel and its bubbles, sampling the table and pegs visible on screen.
- The side window casts soft shadows. Run `python3 demo/bake.py` here to regenerate the peg and tabletop contact shading in `peg-ao.ts`.
- Each pair of eyes samples the visible surface. Bubbles follow particles inside the body.

## Uses
`marching-cubes`, `thickness-translucency`.

## Keep in mind
- The character uses short-range damped springs, gravity and steering; it is not an incompressible liquid solver.
- Only groups with at least a quarter of the particles steer and get eyes. Smaller drops rejoin on contact.
- You can have two creatures at once. Wait for them to reunite before slicing again.
- Call `scene.encode(frame, output, dt)` once per frame with elapsed seconds; it advances at 120 Hz with a 50 ms cap and resizes targets automatically.
- The density grid feeds `marching-cubes` (about 84 MiB for vertices); request `maxStorageBuffersInVertexStage: 2`.
- Call `scene.dispose()` after use; `scene.reset()` restores the body after one second of settling.

## Check
```sh
pnpm registry:check slime-creature
```
