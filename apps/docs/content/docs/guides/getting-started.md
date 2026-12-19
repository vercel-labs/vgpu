---
title: "Getting started"
description: "Start with the public `vgpu` package. A program has one `Gpu` context, explicit WGSL bindings, and explicit frames. There are no global uniforms: time comes from the frame clock (`clock(gpu).time`, `.deltaTime`, `.frameCount`) and resolution comes from targets (`target.size`, `target.texelSize`)."
---

```wgsl
// gradient.wgsl
struct Params { time: f32, texel: vec2f }
@group(0) @binding(0) var<uniform> params: Params;
@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  return vec4f(uv, sin(params.time) * 0.5 + 0.5, 1.0);
}
```

```ts
import { clock, init, effect, frameLoop, surface } from "vgpu";
import gradientShader from "./gradient.wgsl";

const gpu = await init();
const canvas = document.querySelector("canvas")!;
const canvasSurface = surface(gpu, canvas, { dpr: [1, 2] });
const gradient = effect(gpu, gradientShader, {
  set: { params: { time: 0, texel: canvasSurface.texelSize } },
});

canvasSurface.onResize(() => {
  gradient.set({ params: { texel: canvasSurface.texelSize } });
});

const time = clock(gpu);
frameLoop(gpu, (frame) => {
  gradient.set({ params: { time: time.time } });
  frame.pass(canvasSurface, gradient);
});
```

`effect(gpu)`, `draw(gpu)`, and `compute(gpu)` take a prepared `ShaderSource` — the WGSL plus the reflection vgpu reads bindings from — not a WGSL string. The `@vgpu/wgsl` bundler loader turns `import gradientShader from "./gradient.wgsl"` into one at build time, so the browser never loads the WGSL parser; wire it up with [Using vgpu with Next.js and other bundlers](nextjs.docs.md). With no bundler, wrap the WGSL string in `prepareShader()` from `@vgpu/wgsl/prepare` once, before creating the effect, as the headless example below does. Passing a raw string throws `VGPU-SHADER-SOURCE-UNPREPARED`.

Two habits keep this correct as it grows: bindings are set by their WGSL
names — `params` is a struct, so its members nest inside it — and `set()`
writes immediately, so the render loop only writes what actually changes
(`time`); size-class values like `texel` belong in the resize handler.

## Validate with static renders

You do not need a browser — or eyes — to prove a shader right. First, verify
the machine can render at all:

```sh
npx vgpu doctor   # JSON verdict: healthy | unhealthy — each problem with its exact fix
```

`doctor` acquires a real adapter and renders a frame; when something is
missing it prescribes the exact package install or environment variable to
set. Once healthy, render headless and read the pixels back — objective
evidence instead of guesswork:

```typescript
import { writeFileSync } from "node:fs";
import { PNG } from "pngjs";
import { init, effect, target } from "vgpu/node";
import { prepareShader } from "@vgpu/wgsl/prepare";

const SHADER = prepareShader(`
  @fragment fn main() -> @location(0) vec4f {
    return vec4f(0.25, 0.5, 0.75, 1.0);
  }
`); // no loader in Node: reflect the WGSL once, up front
const width = 160;
const height = 90;
const gpu = await init();
const colorTarget = target(gpu, { size: [width, height] }); // small targets stay fast, even on CPU
effect(gpu, SHADER).draw(colorTarget);
const pixels = await colorTarget.color.read({ mipLevel: 0, region: "all" });                   // RGBA bytes — assert on them
const png = new PNG({ width, height });               // ...and write a PNG you can open
png.data.set(pixels);
writeFileSync("frame.png", PNG.sync.write(png));
gpu.dispose();                                        // stops Dawn's polling so the process exits
```

Keep the loop tight: render → read → adjust → render. Every visual claim you
make should be backed by pixels you actually read — assert on `pixels` when you
know the expected value, and open `frame.png` when you need to judge
composition. PNG encoding is project-owned: `pngjs` is one option, any encoder
works.

If the shader lives in its own `.wgsl` file instead of a template string — even
without a bundler — resolve it first with `resolveShader()`, then pass the
resolved WGSL to `prepareShader()`:
[Using vgpu without a bundler](no-bundler.docs.md).

The full step-by-step playbook — from `vgpu docs` to browser validation — is
[The default workflow for developing shaders with vgpu](shader-workflow.docs.md).
When a shader is multi-pass or a user reports a visual bug, do not iterate by
eye: extract the shader's internal values as pixels and diff them against a CPU
reference, following
[Debugging shaders by extracting internal values](shader-debugging.docs.md).

## Default choices

- Use `effect(gpu)` for fullscreen fragment work.
- Use `draw(gpu)` for vertex shaders, meshes, storage-driven vertices, instancing, MRT, and depth.
- Use `effect.draw(target)` for simple single-pass draws; use `frame(gpu, (f) => ...)` to batch multi-pass work and `frameLoop(gpu, ...)` for animation.
- Use `set()` for every binding declared in WGSL; missing bindings fail with `VGPU-R1-BINDING-NEVER-SET`.
- Keep plain JS values plain from their first `set()`; if you need user-owned lifetime, pass a resource from the first `set()`.
- Request optional device capabilities at startup with `init({ requiredFeatures: [...] })` — for example `"timestamp-query"` for `timer(gpu)`; a name the adapter lacks fails init with `VGPU-FEATURE-UNSUPPORTED`.

## Where to go next

Read the concept guides in order — each builds on the previous one:

```sh
vgpu docs cat concepts-context.md         # the Gpu context, surfaces, targets
vgpu docs cat concepts-wgsl-modules.md    # split shaders with import and export
vgpu docs cat concepts-draws.md           # draw(), meshes, instancing
vgpu docs cat concepts-compilation.md     # compile() and pipeline warmup
vgpu docs cat concepts-effects.md         # fragment effects and set()
vgpu docs cat concepts-passes.md          # frame.pass and multi-pass work
vgpu docs cat concepts-frames.md          # frame batching and animation loops
vgpu docs cat concepts-render-bundles.md  # record draws once, replay cheap
```

Shipping this inside an app? Shaders in their own `.wgsl` files need a bundler
loader plus one ambient TypeScript declaration, and the canvas has to live in a
client component:

```sh
vgpu docs cat nextjs.md   # Next.js (Turbopack or webpack), Vite, .wgsl types, canvas component
```

Not using a bundler at all — plain Node, a script, or a test runner? Resolve
`.wgsl` files and their imports yourself:

```sh
vgpu docs cat no-bundler.md   # resolveShader(), headless Node rendering, ESM + CommonJS usage
```

Rendering an actual 3D scene rather than a fullscreen effect? Depth lives on an
offscreen target, so the scene needs two passes — the unified recipe:

```sh
vgpu docs cat two-pass-rendering.md   # offscreen depth target -> composite to canvas
```

Need a technique such as foam, fog, or bloom, or a working scene to start from? When
`vgpu --help` lists `registry`, search it by the effect instead of writing the technique from
memory; it returns verified source and what your renderer must supply:

```sh
vgpu registry search "<effect>"   # then show, cat, and pull --dry-run
vgpu docs cat cli.md              # the registry commands, their output, and exit codes
```

For performance work and testing:

```sh
vgpu docs cat /guides/performance-model.docs.md
vgpu docs cat /guides/performance-patterns.docs.md
vgpu docs cat browser-testing
```

Finishing, opening a PR, or calling a render done? Run the pre-PR checklist
before you hand it over:

```sh
vgpu docs cat shipping-to-production   # correctness gates, measure, free defaults, propose the rest
```
