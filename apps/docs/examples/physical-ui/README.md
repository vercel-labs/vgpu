# Physical UI

A scrolling control panel whose controls are ordinary HTML (buttons, range inputs, switches, a
knob) and whose surfaces (panels, keys, grooves, thumbs, switch tracks, the knurled knob and its
LED ring) are moulded and lit by **one** vgpu canvas. [PortalGL](https://www.portalgl.com) keeps
that canvas glued to the scrolling DOM. The panel drives its own lamp: the knob sets the colour
temperature, the sliders set the lamp's height and intensity and how far everything stands out,
the switches turn shadows, occlusion, gloss and pointer-following on and off, and the keys recall
presets. It uses `vgpu` and `portalgl` core only: no Three.js, no `portalgl/three`, no
`tslExports`.

## Architecture

```text
DOM (React)            layout, text, icons, focus rings, input, ARIA     control-panel.tsx
  │  data-surface boxes
PortalGL DynamicCanvas positions the canvas in the scrolled content     renderer.ts
  │  ("absolute" mode, 25% overscan) and emits the scroll sample it used
SurfaceProjector       PortalGL Projector: boxes → canvas CSS px         projector.ts
  │  springs (press, hover, value, switch travel), lamp
storage buffer + uniforms                                                 surfaces.ts, dynamics.ts
  │
field     → rgba16float, 1 texel per CSS px: height, accent, glow, gloss  field.wgsl
occlusion → rg16float, same size: soft lamp shadow (height-field march)   occlusion.wgsl
            and ambient occlusion
shade     → the canvas, device px: normals, Lambert + Blinn-Phong lamp,   shade.wgsl
            hemisphere sky, LED glow, ACES, sRGB, dither
```

Everything runs in one `frameLoop` tick: `dynamicCanvas.update()` reads the scroll offset,
translates the canvas and calls the projector, which places every surface with that same offset.
Then the springs step, the storage buffer and uniforms are written, and the three passes are
encoded into one submit. React re-renders only when a setting changes.

### Why `absolute` mode, and why the shadows cannot lag

A `fixed` canvas fed with element rectangles lags the DOM by a frame while scrolling, because the
compositor scrolls before JavaScript runs, and with soft shadows that lag is visible. Here the
canvas lives *inside* the scrolled content (`position: absolute`), so the compositor scrolls the
canvas and the DOM together. Once per frame PortalGL re-centres the canvas on the viewport
(`translateY(scrollY − 0.25 · viewportHeight)`) and the shader draws every surface at
`contentY − canvasTop`, computed from the same scroll sample. The 25% overscan above and below
covers what the compositor scrolls in before the next frame. A scripted 2400 px/s scroll measured
0 px error between the canvas position and that sample on every frame.

## The nested scroll root (deviation from "page scroll")

The docs host every example in a fixed-size, `overflow: hidden` box: `/preview/<slug>` renders
`h-screen w-screen overflow-hidden`, and the gallery page embeds that route in an iframe. The
document can never scroll, so this example's root element **is** its scroll root, and PortalGL
treats it as the page:

- `DynamicCanvas` gets custom `scrollGetter` / `scrollListener` (the root's `scrollTop`) and
  `viewportGetter` / `viewportListener` (the root's client size, through a ResizeObserver). These
  are documented constructor options.
- The canvas's containing block is the scrolled content wrapper, which starts at content (0, 0).
  It has `overflow: clip`, so the overscanned canvas cannot make the scroll area longer.

PortalGL 0.2.1 documents nested scroll roots as unsupported, and one piece really does not work
here: `TrackedElement.rect`. Its measurements come from an internal Metri client that adds
`window.scrollY` (always 0 inside this root) to `getBoundingClientRect()`, and then subtracts the
DynamicCanvas scroll sample. That gives the right answer only for hosts measured at scroll 0.
PortalGL re-measures a host whenever it enters or leaves the viewport. After that, its rect is off
by the scroll offset at the moment of measurement (measured here: −407.5 px reported for a switch
at −31.5 px). Metri is not exported from `portalgl`, so its scroll source cannot be redirected
without depending on `@joycostudio/metri` directly.

So `SurfaceProjector` keeps PortalGL's tracker for each host's lifecycle (`dynamicCanvas.track` →
`bind` → `binding.destroy`), but measures each host itself, relative to the canvas's containing
block. That is one `getBoundingClientRect` batch whenever a ResizeObserver reports a layout change,
never per frame. If PortalGL gains nested-root measurements, `measure()` can be replaced with
`tracked.rect`.

## Storage buffer for surfaces, uniforms for the scene

The field pass loops over a `var<storage, read> surfaces: array<Surface>` (four `vec4f` each,
capacity 64, about 20 used) and reads the count from a uniform. A storage buffer fits a list of
records: one `Float32Array` written per frame, a runtime-sized array instead of a fixed-length
uniform array baked into the WGSL, and no 16-byte array-stride padding rules to mirror in
TypeScript. Compatibility mode allows four storage buffers in the fragment stage by default, so no
`requiredLimits` are needed (on Mesa as well). Everything that is one value per frame (lamp
position, colour, power, exposure, depth, switches, field size, content origin) is a uniform
struct set with `effect.set()`. `set()` packs JS arrays into `vec2f` / `vec3f` fields.

## Notes on the brief's open questions

- **`set()` with vectors and struct arrays.** Uniform structs with `vec2f` / `vec3f` fields take
  plain JS arrays (used for every uniform here, checked by typecheck and in the browser). The
  surface list does not go through `set()`: it is a `StorageBuffer` from `storage(gpu, bytes,
  'read')`, bound once and written with `write(Float32Array)`.
- **Canvas above or below the text.** Below. The canvas paints the whole opaque scene (tabletop
  included). The DOM sits above it with transparent backgrounds, so the canvas's `premultiplied`
  alpha mode never composites anything, and text, icons and focus rings stay crisp HTML. Labels use
  a light engraved `text-shadow`.
- **`autoResize` versus PortalGL sizing.** They do not fight. PortalGL owns the canvas's CSS box
  (`height` = viewport × 1.5, width 100%), and vgpu's auto-resize turns that box into drawing-buffer
  pixels (× dpr, clamped to [1, 2]) at the frame boundary. The translate PortalGL animates never
  changes the layout size. At 1280 × 720 and dpr 2 the canvas is 1280 × 1080 CSS px with a
  2560 × 2160 buffer.
- **No WebGPU.** `init()` rejects and `ready` rejects unhandled, so the preview host shows its
  error overlay (the shared pattern of every example). The HTML controls stay operable underneath.

## Accessibility and motion

The controls are native or ARIA widgets: the presets are a `role="radiogroup"` of buttons (one tab
stop; arrow keys move and select), `role="switch"` buttons with clickable labels,
native `<input type="range">` sliders (transparent: the canvas paints the groove and the thumb at
the same position the browser maps the value to), and a `role="slider"` knob that supports
pointer rotation and the arrow, Page Up/Down, Home and End keys. Focus rings are visible orange
outlines. While a control has keyboard focus, the lamp parks just above it. With
`prefers-reduced-motion`, every spring is critically damped (no bounce) and the idle lamp drift
slows down. The drift pauses while a mouse is over the demo or a control is pressed or focused.

## Limits

- Vertical scrolling inside the example's own root only. Horizontal scrolling, sticky and fixed
  hosts, and transformed hosts are not handled.
- A scroll jump larger than the overscan (a quarter of the viewport) within one frame shows the
  flat tabletop colour at the edge until the next frame. If the main thread stalls, the
  compositor can scroll past the overscan (a PortalGL limit too).
- The lamp follows a mouse or pen while it is over the demo. On touch screens it drifts on its own.
