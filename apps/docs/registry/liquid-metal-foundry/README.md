# Liquid metal foundry

Two chrome drops fuse, open into glowing rings and pull apart.
The renderer traces one signed distance field for both the metal and its reflections.

## Run
Open `/examples/liquid-metal-foundry` or `/preview/examples/liquid-metal-foundry` in the docs app.
The gallery command `npx vgpu examples pull liquid-metal-foundry --out ./liquid-metal-foundry` does not yet serve registry examples.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Play | Run the 16-second loop; off initially with reduced motion. |
| Time | Pause and scrub the loop in seconds. |
| Separation | Pull the drops apart or fuse them. Drag either side horizontally or use Left and Right. |
| Punch | Pierce both drops. Drag up to open or down to close, or use Up and Down. |
| Turn | Rotate the sculpture around its vertical axis. |
| Reset | Return to the joined rings and restore the motion preference. |

## How it works
- `foundry.ts` turns the playhead into distance, punch depth and rotation.
- `foundry.wgsl` cuts each sphere, rounds its lip into a ring and blends the halves.
- `passes/metal.wgsl` traces the bent surface and one reflection under studio lights.
- `foundry.ts` spreads bright reflections and hot edges into a glow with a bloom pyramid.
- `passes/display.wgsl` maps the result to display colours.

## Uses
`sdf-operators`, `sphere-tracing`, `pyramid-bloom`, `filmic-tone-curves`, `oklab-color`.

## Keep in mind
- The shapes follow a timeline, not a fluid simulation.
- Each pixel takes four samples. The longer side of the internal image stops at 2048 pixels.

## Check
```sh
pnpm exec vitest run apps/docs/registry/liquid-metal-foundry
```
