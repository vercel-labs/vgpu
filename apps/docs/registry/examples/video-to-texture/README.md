# Video to Texture

A spinning cube with a short looping video clip playing on each face. It shows how to upload video to the GPU only when a new frame has been decoded, while the cube keeps drawing at the display's refresh rate.

## Run
```sh
npx vgpu registry pull example:video-to-texture --out ./video-to-texture
```

Live page: `/examples/video-to-texture`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag | Orbit around the cube; it keeps spinning on its own |
| Wheel or pinch | Move closer or further |
| Arrow keys, + and - | Orbit and zoom when the canvas has focus |

## How it works
- `video-source.ts` plays the clip in a muted, looping video element that is never added to the page.
- It marks a frame as new from `requestVideoFrameCallback`, which fires once per decoded frame; browsers without it fall back to checking the playback time at 30 fps.
- Each display frame, `renderer.ts` asks whether there is a new frame and, only then, copies it into a texture with `copyExternalImageToTexture` (`scene.ts` `uploadFrame`).
- `cube.wgsl` draws the cube, centre-cropping the 640 x 360 picture onto each square face.
- `orbit-controls.ts` turns pointer input into a goal `orbitRig` and eases a second rig toward it with `smoothRig`; `scene.ts` builds the view from that rig.

## Keep in mind
- The clip runs at 30 fps, so on a 120 Hz display three frames out of four reuse the last upload.
- If the video fails to load, the cube shows a test pattern instead.
- The clip lives in `apps/docs/public/examples/video-to-texture/`, served at `/examples/video-to-texture/`; a pulled copy must serve it there. Its licence and source are in `provenance.md`.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/video-to-texture
```
