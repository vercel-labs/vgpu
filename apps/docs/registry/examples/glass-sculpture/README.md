# Glass Sculpture

A clear glass shape turning on a studio floor, with bright highlights and coloured fringes where light bends through it. It shows one fragment shader that raymarches the shape and follows light through the glass: refraction, reflection inside it, colour separation (dispersion) and tinting by thickness, followed by a bloom.

## Run
```sh
npx vgpu registry pull example:glass-sculpture --out ./glass-sculpture
```

Live page: `/examples/glass-sculpture`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Move the pointer over the canvas (no press) | Moves the key light; 2.5 s after you stop, it drifts on its own again |
| Drag on the canvas | Orbits the camera |
| Mouse wheel | Zooms in and out |
| Shape | Knot, Gyroid (the default) or Droplets |
| Glass | Tint: Clear, Rose, Cobalt or Emerald |
| Light rig | Studio, Noir, Gel or Golden; the change eases in |
| Dispersion | Splits refraction into red, green and blue |
| Turntable | Spins the shape |
| Render scale | 50%, 75% (the default) or 100% of the canvas resolution; lower also takes fewer march steps |

## How it works
- `sculpture.wgsl` marches each view ray to the shape or the floor, into an HDR target at the render scale (`scene.ts`).
- On the shape, it mixes a reflection of the studio with light traced through the glass: up to 3 bounces inside, darkened by the distance travelled for tinted glass.
- `bloom-extract.wgsl` keeps the bright parts at a quarter of that size, and `bloom-blur.wgsl` blurs them horizontally, then vertically.
- `present.wgsl` adds the bloom, tone maps, and writes the canvas.

## Keep in mind
- Dispersion traces the glass three times per pixel, once per colour. Turn it off, or lower Render scale, on a slow GPU.
- The canvas runs at the device pixel ratio clamped to 1 to 2, and the render scale applies on top.
- The panel uses `lil-gui`.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/glass-sculpture
```
