# Spring Choreography

Half a million glowing particles morph in a loop between a wave field, a sphere and a torus knot, each one arriving on its own spring and delay. It shows a timeline from the `motion` library driving a GPU particle system: the springs are baked into a table, and a compute pass places every particle from the timeline's time alone.

## Run
```sh
npx vgpu registry pull example:spring-choreography --out ./spring-choreography
```

Live page: `/examples/spring-choreography`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Hover, or press and drag | Pushes the particles away from the pointer; they spring back when it leaves |
| Click or tap without moving | Sends a burst out from that point |
| Timeline: Play/Pause, Time, Speed, Jump to, Replay morph, Burst from centre | Playback of the 18 s loop (6 s per shape) |
| Spring: Preset, Stiffness, Damping, Mass | The spring every particle follows |
| Stagger: Pattern, Spread (s), Ease | The order and spread of each particle's delay |
| Look: Particles, Colour, Streaks, Trails, Bloom, Exposure, Calm motion | Count (65k to 1M), colouring, motion streaks, fading trails, glow and brightness |

## How it works
- `motion` plays the timeline and calls `renderer.ts` in its render step each frame; the renderer lists the morphs in flight (`choreography.ts`).
- When a spring or stagger changes, the renderer samples it into a lookup table for the GPU.
- `swarm.wgsl` (compute, one thread per particle) adds each in-flight morph scaled by the spring at that particle's delayed time, then the pointer push and bursts.
- `sprites.wgsl` draws each particle as a spark or a streak into an HDR target; with Trails on, `fade.wgsl` dims the last frame instead of clearing it.
- With Bloom on, `bright.wgsl` and four `blur.wgsl` passes add a near and far glow; `composite.wgsl` writes the canvas (`pipeline.ts`).

## Keep in mind
- The sprite pass reads particles in the vertex stage, so the device needs `maxStorageBuffersInVertexStage` of at least 1.
- Particles default to 524,288; 1M doubles the compute and draw cost.
- Calm motion (on with reduced motion) uses critically damped springs, no streaks, and slower playback.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/spring-choreography
```
