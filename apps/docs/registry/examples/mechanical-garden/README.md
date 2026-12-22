# Mechanical Garden

A pack of four-legged robot dogs trots across a grey training ground that you can raise, lower, and send them across. It shows legs solved by inverse kinematics on the CPU (FABRIK, from the `math` package) and every robot part drawn as an instance from `vgpu/scene`.

## Run
```sh
npx vgpu registry pull example:mechanical-garden --out ./mechanical-garden
```

Live page: `/examples/mechanical-garden`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Orbit tool (1) | Drag orbits, right-drag or Shift-drag pans, two fingers orbit and pinch |
| Elevate, Lower tools (2, 3) | Press on the ground to raise or lower it; Radius and Strength sliders appear in the bar |
| Destination tool (4) | Press and drag to aim, release to send the robots; Clear destination cancels it |
| Wheel, pinch, + / - | Zooms, in every tool |
| Arrows, Enter or Space (canvas focused) | Move the cursor; sculpt while held, or set the destination |
| P, . | Pause; step once |
| Settings panel | Preset, robot count (1 to 48), pace, seed, follow camera, idle orbit, a debug view, live stats |

## How it works
- `colony.ts` steps every robot at a fixed 1/60 s; `robot.ts` plans the gait and `leg.ts` solves each leg with `fabrik3`.
- `terrain.ts` edits a 161 x 161 height grid with the brush, limiting slopes so the robots can walk it; only the changed rows are uploaded.
- `rig.ts` poses every part of every robot and publishes the instance data (`pipeline.ts`).
- Shadow pass: the ground and all parts go into a 2048 x 2048 depth map from the sun, every frame.
- Scene pass into a multisampled target: `floor.wgsl`, `terrain.wgsl`, the parts with `parts.wgsl`, and the debug lines (`debug.wgsl`) when on. `present.wgsl` writes the canvas.

## Keep in mind
- The stress preset runs 48 robots; the Stats folder shows the simulation's CPU time and dropped steps.
- The ground stays between -0.3 and 0.85 units high, and slopes are capped at 26 degrees.
- With reduced motion on, the pace starts slower. The settings use `lil-gui`; the tool bar is plain DOM (`toolbar.ts`).

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/mechanical-garden
```
