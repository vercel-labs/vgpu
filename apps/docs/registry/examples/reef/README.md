# Reef

A school of yellow-tailed fish threads through a reef as a grey shark passes below.
Each fish responds to its neighbours rather than following a recorded path.

## Run
Live page: `/examples/reef` or `/preview/examples/reef` for the full canvas.
This example runs on the site and is not available through `npx vgpu examples pull`.

## Controls
Drag to orbit and scroll or pinch to swim closer; arrow keys and + and - do the same when the canvas has focus. Camera & light holds the same yaw, pitch and distance as sliders, plus light and pause. The counter reports the last 60 frames’ median interval.

## How it works
- A spatial grid lets 2,304 fish steer toward nearby fish and away from the shark; the vertex shader bends their tails with speed.
- One sun lights everything. A 2048² shadow map lets the reef and the school shade the sand, each other and the water.
- Caustics come from the waves overhead: how strongly a small sum of travelling waves focuses the refracted sunlight at each depth.
- A water pass marches each pixel's ray through the shadow map, so the school cuts the light shafts; red is absorbed faster than blue. Looking up shows Snell's window.
- A 128² fluid grid carries sand stirred by the shark; marine snow drifts in a curl field and blurs into soft discs up close.
- The image is multisampled, then bloomed, tone mapped with a filmic curve and dithered.

## Uses
- `boids` for motion, `stable-fluids` for sand, `curl-noise` for plankton and `pyramid-bloom` for the glow.

## Keep in mind
- Steering is not hard collision detection; a smooth bank lifts the school over coral, not around individual branches.
- The two embedded glTF files come from `demo/model.py` run from the repository root.
- Reduced motion starts paused.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/reef
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON apps/docs/registry/examples/reef/demo/render.ts <output-dir>
```
The render script writes five camera angles as PNGs and prints the median frame time.
