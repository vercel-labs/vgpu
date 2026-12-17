# Liquid metal foundry

Eight drops of metal merge, twist into a knot and cool before melting again.
The renderer traces one signed distance field for both the metal and its reflections.

## Run
Open `/examples/liquid-metal-foundry` or `/preview/examples/liquid-metal-foundry` in the docs app.
The gallery command `npx vgpu examples pull liquid-metal-foundry --out ./liquid-metal-foundry` does not yet serve registry examples.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Play or Space | Play or pause the 16-second loop. Reduced motion starts on the finished sculpture. |
| Drag or arrow keys | Orbit the camera without changing playback. |
| Time | Pause and scrub through the casting. |

## How it works
- `passes/studio.wgsl` draws the workshop lights once. `foundry.ts` filters them for different surface roughnesses.
- `foundry.ts` sends eight drops along staggered spirals toward a shared centre.
- `foundry.wgsl` opens the sphere into a ring and winds its cross-section into a single knot.
- `passes/metal.wgsl` traces one reflection and adds liquid ripples, glowing scale and brushed steel grain.
- `foundry.ts` spreads the heat glow with a bloom pyramid.
- `passes/display.wgsl` maps the result to display colours.

## Uses
`sdf-operators`, `sphere-tracing`, `pyramid-bloom`, `filmic-tone-curves`, `oklab-color`, `split-sum-ibl`, `sh-irradiance`, `simplex-noise`, `brushed-grain`.

## Keep in mind
- The shapes follow a timeline, not a fluid simulation.
- Each pixel takes four samples. The longer side of the internal image stops at 2048 pixels.

## Check
```sh
pnpm exec vitest run apps/docs/registry/liquid-metal-foundry
```
