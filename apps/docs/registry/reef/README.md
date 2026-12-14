# Reef

A school of yellow-tailed fish threads through a reef as a grey shark passes below.
Each fish responds to its neighbours rather than following a recorded path.

## Run
Live page: `/examples/reef` or `/preview/examples/reef` for the full canvas.
`npx vgpu examples pull` serves the gallery examples only; it does not serve registry examples yet.

## Controls
Open Camera & light to orbit with yaw and pitch, change distance and light, or pause. The counter reports the last 60 frames’ median interval.

## How it works
- A spatial grid lets 2,304 fish steer toward nearby fish and away from the shark.
- Two small meshes supply the bodies; the vertex shader bends the tails with speed.
- Light patterns move across the sand while the water absorbs red faster than blue.
- A 128² fluid grid carries sand stirred by the shark over the channel.
- Plankton drifts in a changing curl field.

## Uses
- `boids` for motion, `stable-fluids` for sand and `curl-noise` for plankton.

## Keep in mind
- Steering is not hard collision detection; a smooth bank lifts the school over coral, not around individual branches.
- The two embedded glTF files come from `demo/model.py` run from the repository root.
- Reduced motion starts paused.

## Check
```sh
pnpm exec vitest run apps/docs/registry/reef
```
