# Physical UI

A scrolling control panel of keys, sliders, switches and a knob that look moulded from one material and lit by a desk lamp. It shows ordinary HTML controls drawn over by one vgpu canvas: the HTML handles text and input, and the canvas paints and lights every surface, kept in place while scrolling by `portalgl`.

## Run
```sh
npx vgpu registry pull example:physical-ui --out ./physical-ui
```

Live page: `/examples/physical-ui`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Temperature knob (drag, or arrows, Page Up/Down, Home, End) | Lamp colour, warm to cool |
| Height, Intensity | Lamp height and brightness |
| Follow pointer | The lamp follows a mouse or pen over the demo; otherwise it drifts |
| Morning, Noon, Dusk, Night | Presets for the three lamp values |
| Shadows, Occlusion, Gloss, Depth | Turn the soft shadow, contact darkening and shine on or off; how far surfaces stand out |

## How it works
- `control-panel.tsx` renders the controls as transparent HTML; each surface is marked with `data-surface`.
- `renderer.ts` places the canvas inside the scrolled content with `portalgl`'s `DynamicCanvas` (25% overscan above and below), and `projector.ts` measures each surface box relative to it.
- Each frame, `dynamics.ts` steps the springs (press, hover, values, lamp), and `surfaces.ts` writes the surfaces into a storage buffer of up to 64 records.
- `field.wgsl` draws a height field (height, accent, glow, gloss) at one texel per CSS pixel, and `occlusion.wgsl` computes the lamp shadow and ambient occlusion from it.
- `shade.wgsl` derives normals, lights them with the lamp and sky, tone maps, and writes the canvas (`pipeline.ts`).

## Keep in mind
- The canvas scrolls with the content, so shadows do not lag the DOM; a scroll jump larger than the overscan in one frame shows bare tabletop at the edge.
- The example scrolls inside its own root, not the page, and `projector.ts` measures surfaces itself because `portalgl` does not support nested scroll roots.
- With reduced motion on, springs do not bounce and the lamp drifts slower.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/physical-ui
```
