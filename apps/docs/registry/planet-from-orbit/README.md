# Planet from orbit

Clouds catch the last sunlight above an ocean as the camera moves into night. The blue rim and the sunset come from one set of tables that works from the surface to space.

## Run
Live page: `/examples/planet-from-orbit` or `/preview/examples/planet-from-orbit` for the full canvas.
The gallery command `npx vgpu examples pull planet-from-orbit --out ./planet-from-orbit` is not available for registry items yet; use the live page from this checkout.

## Controls
| Control | What it changes |
| --- | --- |
| Drag | Look around |
| Zoom or scroll | Narrow or widen the field of view |
| Sun (°) | Set the starting sun elevation |
| Drift | Pause or resume orbital motion |
| Reset | Return to the starting view and time |

## How it works
- `orbit.ts` bakes the atmosphere on the first frame only.
- `passes/orbit.wgsl` intersects each ray with the planet and a cloud shell, then shades land, water or stars.
- In the same pass it adds the light scattered along each segment, compresses highlights and dithers the result.

## Uses
- `bruneton-precomputed-scattering` for sky, sunlight and haze; `ggx-microfacet-brdf` for the glint.
- `simplex-noise` and `oklab-color` for terrain and clouds; `pcg-hash` for stars and dither; `filmic-tone-curves` for display.

## Keep in mind
- The cloud deck is a surface, not a volume, and its shadows use one offset sample.
- The camera stays at 420 km. Moving the sun changes the lighting without another bake.
- Drift starts paused when reduced motion is requested.

## Check
```sh
pnpm exec vitest run apps/docs/registry/planet-from-orbit
```
