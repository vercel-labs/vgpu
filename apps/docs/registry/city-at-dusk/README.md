# City at dusk

Fly between towers as the low sun crosses an avenue. Watch which buildings the renderer skips behind the skyline.

## Run
```sh
npx vgpu examples pull city-at-dusk --out ./city-at-dusk
```
Open `/examples/city-at-dusk` or `/preview/city-at-dusk` for the full canvas.

## Controls
- Drag or use arrow keys to look around; scroll or use Altitude to rise and descend.
- Fly pauses the camera, Fast pass accelerates it, and Reset view returns to the bridge.
- Culling switches between the packed draw and all 6,051 instances.
- Lot map shows retained buildings in mint and rejected ones in red, looking down with north at the top.

## How it works
- Twelve meshes share an index buffer.
- A depth pass and projected boxes feed a compact list of visible instances for one indirect surface draw.
- Two equal-size maps soften the sun shadows. Sky, contacts and haze light the surfaces before motion blur, bloom and tone mapping.

## Uses
- `depth-pyramid-culling`, `parallel-split-shadow-maps`, `variance-shadow-maps`
- `sky-view-lut`, `aerial-perspective-volume`, `scalable-ambient-obscurance`
- `motion-blur-reconstruction`, `pyramid-bloom`, `filmic-tone-curves`

## Keep in mind
- The map shows the culling decision even when the full draw is selected; it omits both bridges and the ground.
- The depth prepass costs time; fewer visible buildings do not necessarily mean a faster frame.
- Shadows can leak near overlapping towers, and the flight loops at the far end.
- `demo/model.py` generates the embedded glTF kit; no textures or external assets are needed.

## Check
```sh
pnpm exec vitest run apps/docs/registry/city-at-dusk
```
