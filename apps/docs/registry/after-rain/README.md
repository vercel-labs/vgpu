# After rain

Watch the focus move from drops on a window to a sunset over the sea. The drops turn into bright circles as the clouds come into focus.

## Run
Live page: `/examples/after-rain`.
`npx vgpu examples pull` serves the gallery examples only; it does not serve registry examples yet.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag, Yaw, Pitch | Look around the horizon |
| Rack focus | Move focus back and forth every ten seconds |
| Focus (m) | Set the sharp distance and stop the automatic move |
| F-number | Lower it for a shallower sharp region |
| Drop scale | See the drops closer up |

## How it works
- `after-rain.ts` draws the sky tables, clouds and their reflection table.
- `passes/coast.wgsl` shades the ocean with waves and the reflected sky.
- `passes/glass.wgsl` draws the wet pane and assigns distances to the pane and the view beyond it.
- `after-rain.ts` applies the lens and bloom before `passes/grade.wgsl` adjusts contrast.

## Uses
`sky-view-lut`, `adaptive-cloud-layer`, `raymarched-cloud-layer` (hash), `gerstner-waves`, `microfacet-water`, `bokeh-gather-dof`, `pyramid-bloom`.

## Keep in mind
- The camera looks around from a fixed point; the drops stay on the glass.
- The drops invert the image rather than tracing light through water.
- The panel starts closed; reduced motion starts with the scene still.

## Check
```sh
pnpm exec vitest run apps/docs/registry/after-rain
```
