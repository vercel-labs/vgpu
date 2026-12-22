# City at dusk

Fly along a blocky, low-polygon, flat-shaded boulevard towards a square sun. Drop to the pavement or stop beside a balcony to look into the rooms.

## Run
Open `/examples/city-at-dusk` or `/preview/examples/city-at-dusk` for the full canvas. Pull: `npx vgpu registry pull example:city-at-dusk --out ./city-at-dusk`.

## Controls
- Camera selects Skyline, Avenue, Facade or Sky and pauses the flight for inspection.
- Drag or use arrow keys to look around; scroll or use Altitude to rise and descend.
- Fly pauses the camera, Fast pass accelerates it, and Reset view returns to the bridge.
- Culling switches between retained lots and all 6,048 lots at the same detail thresholds.
- Lot map shows retained buildings in mint and rejected ones in red, looking down with north at the top.

## How it works
- Twelve towers each have three detail levels, sharing an index buffer with twenty street pieces.
- A 320×180 pass draws only nearby solid cores; the boxes grow and the cores shrink to cover four metres of camera travel.
- A scan packs survivors into indirect draws by piece and projected size. Street props have their own distance limit.
- Four samples per pixel cover room and cloud edges. Light bands average over the pixel width; geometry silhouettes can still shimmer.
- Window rays meet the walls, furniture and ceiling lights behind the glass; each room has its own light and blinds.
- Box clouds drift across stepped bands. Lamps cast stepped halos and tiled reflections. Smooth haze separates distant blocks without popping during flight.

## Uses
- `interior-mapping`, `stepped-gradient`, `block-cloud-layer`
- `depth-pyramid-culling`, `parallel-split-shadow-maps`, `variance-shadow-maps`
- `sky-view-lut`, `aerial-perspective-volume`, `depth-point-obscurance`
- `motion-blur-reconstruction`, `pyramid-bloom`, `filmic-tone-curves`

## Keep in mind
- The map shows the culling decision even when the full draw is selected; it omits street props.
- Add `?measure` to the preview to time paired 720p flights at a 1280×720 viewport; the canvas data attributes hold medians and p95s.
- Shadows can leak near overlapping towers, and the flight loops at the far end.
- Run `demo/model.py` in a fresh background session with `-- <output-directory>` to regenerate the embedded glTF kit and editable scene.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/city-at-dusk
```
