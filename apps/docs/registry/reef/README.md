# Reef

A school of yellow-tailed fish threads through a reef as a grey shark passes below.
Each fish responds to its neighbours rather than following a recorded path.

## Run
```sh
pnpm --filter docs dev
```
Open `/preview/reef` on the docs server.

## Controls
Open Camera & light to orbit with yaw and pitch, change distance and light, or pause.

## How it works
- A spatial grid lets 2,304 fish steer toward nearby fish and away from the shark.
- Two small meshes supply the bodies; the vertex shader bends the tails with speed.
- Light patterns move across the sand while the water absorbs red faster than blue.
- Plankton drifts in a changing curl field.

## Uses
- `boids` for motion and `curl-noise` for plankton.

## Keep in mind
- Steering is not hard collision detection; a smooth bank lifts the school over coral, not around individual branches.
- The two embedded glTF files come from `demo/model.py` run from the repository root.
- Reduced motion starts paused.

## Check
```sh
pnpm exec vitest run apps/docs/registry/reef
```
