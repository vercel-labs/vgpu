# Slime creature

Lead a little slime through a gap and split it into two creatures that find each other again.

## Run
Open `/examples/slime-creature` or mount `page.tsx` in the docs preview host.

## Controls
| Control | Effect |
| --- | --- |
| Pointer, touch or arrow keys | Steer across the tabletop. |
| Slice or S | Cut across the center and send the halves apart. |
| Pause or Space | Freeze or resume. Reduced motion starts paused. |
| Reset or R | Return the particles to their starting positions. |

## How it works
- Neighboring particles push apart under compression and stretch like [damped springs](https://www.cs.cmu.edu/~baraff/pbm/particles.pdf).
- A cut breaks the springs across it. Each half pulls toward its own center until it settles, then [steers toward the other](https://red3d.com/cwr/papers/1999/gdc99steer.pdf).
- The renderer builds triangles from particle density and measures how far light travels through the slime.
- Each pair of eyes samples the visible surface. Bubbles follow particles inside the body.

## Uses
`marching-cubes`, `thickness-translucency`.

## Keep in mind
- The character uses short-range damped springs, gravity and attraction to each half’s center; it is not an incompressible liquid solver.
- The halves stop steering until the cut impulse dissipates, then seek one another and reconnect on contact.
- Call `scene.encode(frame, output, dt)` once per frame with elapsed seconds; it advances at 120 Hz with a 50 ms cap and resizes targets automatically.
- The density grid feeds `marching-cubes` (about 84 MiB for vertices); request `maxStorageBuffersInVertexStage: 2`.
- Call `scene.dispose()` after use; `scene.slime.reset()` restores the original body.

## Check
```sh
pnpm registry:check slime-creature
```
