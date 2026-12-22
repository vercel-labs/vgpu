# Glass Fractal

A beveled glass tetrahedron on a pale floor holds a dark grey fractal of small tetrahedra, which can melt into a glossy white orb that ripples slowly. It shows screen-space transmission: the inside is rendered first, then the glass front bends and tints that image instead of tracing rays through the scene.

## Run
```sh
npx vgpu registry pull example:glass-fractal --out ./glass-fractal
```

Live page: `/examples/glass-fractal`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Fractal, Orb | Morphs the inner mesh between the fractal and the orb |
| Move the mouse over the page | Tilts the camera a few degrees toward the pointer (mouse only) |
| Glass fractal material panel (closed at start) | Debug views and overlays, camera, the two inner materials, glass (IOR, frost, colour shift, iridescence), floor shadows, environment rotation and exposure |

## How it works
- At start, `hero-glass-assets.ts` fetches two meshes and a prefiltered studio cube map from `/examples/glass-fractal/`.
- Pass 1, into an offscreen target with depth (`scene.ts` `renderHeroFractalScene`): `hero-fractal-background-draw.wgsl` draws the floor with soft contact shadows, `hero-glass.wgsl` the inside faces of the glass, then `hero-fractal-mesh.wgsl` the fractal or orb.
- Pass 2, to the canvas: `hero-fractal-present.wgsl` copies that image, then `hero-glass-transmission.wgsl` draws the glass front.
- The front shader refracts each view ray, samples the inside image where it lands (with frost and an RGB shift), and adds reflections of the cube map (`hero-glass-environment.wgsl`).
- The orb shape comes from the same mesh: `hero-fractal-mesh.wgsl` moves each vertex between its fractal and sphere position.

## Keep in mind
- Frames are drawn on demand: when the pointer moves, a setting changes, the morph runs, or the orb is showing (it animates). An idle fractal draws nothing.
- Refraction can only show what the inside image holds; rays that land off screen take its edge pixels.
- The meshes and cube map are in `apps/docs/public/examples/glass-fractal/`, not in the pulled files; a pulled copy must serve them at `/examples/glass-fractal/`. In the repository, `tools/` holds the scripts that generate them.
- With reduced motion on, the morph jumps instead of easing. The panel uses `lil-gui`.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/glass-fractal
```
