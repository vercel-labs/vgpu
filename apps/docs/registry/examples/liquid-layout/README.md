# Liquid Layout

Eight cards on a dark grid floor, drawn as smoked glass that bends the grid and melts together where cards meet as they shuffle, filter and drag. It shows a DOM layout animated by the `motion` library and a vgpu renderer that reads the cards' positions every frame and draws them as one liquid.

## Run
```sh
npx vgpu registry pull example:liquid-layout --out ./liquid-layout
```

Live page: `/examples/liquid-layout`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag a card | Reorders the grid; arrow keys do the same for the focused card |
| Click a card | Opens its detail panel; its close button returns |
| Shuffle, Filter (All, vgpu, Motion) | Reorders the cards, or shows only one group |
| Autoplay | Runs a loop of moves, shuffles, filters and openings; pauses for 6 s after you interact |
| Merge radius, Refraction, Dispersion, Bloom | How far cards melt together, how much the glass bends and splits colour, how much glow |
| Stiffness, Damping | The spring of the layout animations |

## How it works
- The cards are real buttons, laid out by CSS grid and animated by `motion` (`liquid-cards.tsx`). They have no fill of their own.
- After `motion` writes its styles each frame, `renderer.ts` measures every card and `liquid-dynamics.ts` turns each into a rounded rectangle with softness and wobble.
- `backdrop.wgsl` draws the grid floor, and `field.wgsl` blends the rectangles into one distance field at CSS-pixel resolution (`liquid-pipeline.ts`).
- `shade.wgsl` lights that field as glass that refracts the floor near its edges.
- `bright.wgsl` and two `blur.wgsl` passes add a faint quarter-resolution bloom, and `composite.wgsl` tone maps to the canvas.

## Keep in mind
- `motion`'s frame loop drives the renderer: vgpu draws in its post-render step so the glass and the DOM move together.
- The field holds at most 32 rectangles (`MAX_PRIMS` in `liquid-dynamics.ts`).
- With reduced motion on, Autoplay starts off. The panel uses `lil-gui` and starts closed below 1440 px wide.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/liquid-layout
```
