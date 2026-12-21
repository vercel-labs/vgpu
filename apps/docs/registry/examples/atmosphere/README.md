# Atmosphere & Clouds

A standing view of a sky with volumetric clouds, distant mountains and haze, at a sun position you choose. It shows a sky computed from lookup tables (LUTs: small textures of precomputed results, following Hillaire 2020) and clouds that are raymarched, that is, sampled in steps along each view ray.

## Run
```sh
npx vgpu examples pull atmosphere --out ./atmosphere
```

Live page: `/examples/atmosphere`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag on the canvas | Look around (yaw and pitch; pitch limited to -89 to 89 degrees) |
| Sun elevation (°), Sun azimuth (°) | Sun position, eased over about 250 ms |
| Altitude (km) | Camera height, 0 to 4 km |
| Exposure (EV), Tonemap | Brightness (2^EV) and display curve: AGX, ACES, NEUTRAL, NONE |
| Haze (×) | Aerosol density; re-bakes the transmittance and multi-scatter tables |
| Cloud coverage, Cloud detail (×), Cloud type, Weather seed | Cloud amount (0 turns clouds off), edge detail, stratus (-1) to cumulus (1), weather-map patch |
| Cloud shadows | Whether clouds shade terrain and air |

## How it works
- Once, at setup (`renderer.ts` `createGraph`): compute passes bake cloud shape noise `cloud-shape-noise.wgsl` (128³), detail noise `cloud-detail-noise.wgsl` (32³), `weather-map.wgsl` (1024²), `curl-noise.wgsl` (128²) and `terrain-heightmap.wgsl` (2048²).
- Each frame starts with compute dispatches, which vgpu submits immediately, before the frame's render passes: `multiscatter-lut.wgsl` (32 x 32, only on the frame after a transmittance bake), `cloud-shadow.wgsl` and `cloud-shadow-blur.wgsl` (512² maps, only with Cloud shadows on and coverage above 0), `aerial-lut.wgsl` (96 x 64 x 32, haze over distance), `frame-constants.wgsl` (one workgroup).
- Render passes: `transmittance-lut.wgsl` (256 x 64, on the first frame and after Haze changes), `terrain-sun-depth.wgsl` (3 shadow maps of 2048², only when the sun moved), then `sky-view-lut.wgsl` (192 x 108).
- Scene: `terrain-depth.wgsl` depth prepass, `haze-march.wgsl` and `haze-resolve.wgsl` (full-resolution haze shadowing, blended with the previous frame), then `scene.wgsl` shades terrain, sky and sun.
- Clouds: `clouds-march.wgsl` marches a subset of texels at half resolution, `clouds-resolve.wgsl` merges them into last frame's result (`clouds-temporal.wgsl` holds the layout).
- `present.wgsl` upsamples the clouds, applies exposure and tonemap, dithers, and writes the canvas.

## Keep in mind
- Needs write-only storage textures: `rgba16float` (2D and 3D) and `rgba8unorm`. `scene.wgsl` reads the prepass depth as `texture_2d<f32>` to stay valid in compatibility mode.
- Device pixel ratio is capped at 1 and the loop at 60 fps; `?bench` on the page URL times each pass (`bench.ts`). The FPS row is read-only. A moving sun re-renders three 2048² depth maps.
- After a change, one frame re-marches every cloud texel; at rest each frame re-marches one texel in 16 and blends it into the history, so cloud noise fades over the following seconds. The page starts from the `golden-hour` preset and has no preset menu. `tuning.ts` also defines 10 km and 35 km presets, which the page does not use; its Altitude slider stops at 4 km.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/atmosphere
```
