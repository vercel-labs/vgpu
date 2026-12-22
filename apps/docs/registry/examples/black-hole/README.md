# Black Hole

A black hole with a glowing ring of gas around it and stars bent by its gravity, seen from a fixed distance. It shows raymarching: every pixel follows a light ray along a curved path in one fragment shader, followed by a bloom (glow) chain.

## Run
```sh
npx vgpu registry pull example:black-hole --out ./black-hole
```

Live page: `/examples/black-hole`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Move the pointer over the canvas (no press needed; touch drag works) | Viewing angle around the hole: left to right turns +126 to -126 degrees, top to bottom tilts -63 to +63 degrees. The camera eases toward it, 12% per frame |

## How it works
- `black-hole.wgsl` draws the scene into an `rgba16float` target at canvas size. Each ray starts 21 units from the hole and takes up to 256 steps, bent by `geodesicAcceleration`. It ends at the horizon (radius 1.015 or less) or escapes to the star field. On the way it samples a thin disk between radius 3 and 9.5: colour by heat, rotation by `0.42 / r^1.5`, plus Doppler and redshift factors.
- `bright-pass.wgsl` keeps the part brighter than luminance 1 (soft knee 0.6) in a small target, at most 360 px tall.
- `blur.wgsl` runs four times between two small targets: horizontal then vertical at radius 1, then horizontal then vertical at radius 2.4 (9-tap Gaussian). `pipeline.ts` `renderChain` orders the passes.
- `composite.wgsl` adds the scene and 0.9 times the bloom, scales by 1.15, applies ACES tone mapping, a vignette and gamma 2.2, and writes the canvas.

## Keep in mind
- Per frame: 7 passes. The scene pass costs up to 256 steps for every pixel; device pixel ratio is capped at 1.6. The blur passes are small.
- A ray that uses all 256 steps without reaching the horizon or escaping keeps the disk light it gathered but gets no stars: stars are added only to escaped rays.
- The Doppler term is deliberately gentle: clamped to 0.72 to 1.55 before it is raised to 1.5 in `volumeSample`, so the glow stays nearly symmetric.
- `index.tsx` shows no controls or hints: pointer movement is the only input.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/black-hole
```
