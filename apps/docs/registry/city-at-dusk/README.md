# City at dusk

Fly along a copper and blue Art Deco boulevard in the last light of day. Drop to the pavement or stop beside a balcony to look into the rooms.

## Run
```sh
npx vgpu examples pull city-at-dusk --out ./city-at-dusk
```
Open `/examples/city-at-dusk` or `/preview/city-at-dusk` for the full canvas.

## Controls
- Camera selects Skyline, Avenue or Facade and pauses the flight for inspection.
- Drag or use arrow keys to look around; scroll or use Altitude to rise and descend.
- Fly pauses the camera, Fast pass accelerates it, and Reset view returns to the bridge.
- Culling switches between retained lots and all 6,048 lots at the same detail thresholds.
- Lot map shows retained buildings in mint and rejected ones in red, looking down with north at the top.

## How it works
- Twelve towers each have three detail levels, sharing an index buffer with twenty street pieces.
- A 320×180 pass draws only nearby solid cores; the boxes grow and the cores shrink to cover four metres of camera travel.
- A scan packs survivors into indirect draws by piece and projected size. Street props have their own distance limit.
- Window rays meet the walls, furniture and ceiling lights behind the glass; each room has its own light and blinds.
- Two equal-size maps soften the sun shadows. Sky, contacts and haze light the surfaces before motion blur, bloom and tone mapping.

## Uses
- `depth-pyramid-culling`, `parallel-split-shadow-maps`, `variance-shadow-maps`
- `sky-view-lut`, `aerial-perspective-volume`, `scalable-ambient-obscurance`
- `motion-blur-reconstruction`, `pyramid-bloom`, `filmic-tone-curves`

## Keep in mind
- The map shows the culling decision even when the full draw is selected; it omits street props.
- Add `?measure` to the preview to time paired 720p flights at a 1280×720 viewport; the canvas data attributes hold medians and p95s.
- Shadows can leak near overlapping towers, and the flight loops at the far end.
- Run `demo/model.py` in a fresh background session with `-- <output-directory>` to regenerate the embedded glTF kit and editable scene.

## Check
```sh
pnpm exec vitest run apps/docs/registry/city-at-dusk
```
