# vgpu

## 0.7.1

### Patch Changes

- d424a4f: Use one CLI command for discovery: `vgpu registry search ocean` returns both example scenes and primitives. Filter with `--examples` or `--primitives`. The separate `vgpu examples` command has been removed.

  [Migration guide](https://github.com/vercel-labs/vgpu/blob/v0.7.1/docs/migrations/0.7.1.docs.md).

  - @vgpu/core@0.7.1
  - @vgpu/wgsl@0.7.1
  - @vgpu/wgsl-std@0.7.1
  - @vgpu/adapter-node@0.7.1
  - @vgpu/adapter-mock@0.7.1

## 0.7.0

### Minor Changes

- 4c7a8a6: Use `vgpu registry search`, `show`, `cat` and `pull` to find shader techniques and scenes, inspect source, and copy a verified tree including its primitive dependencies. The `registry` MCP tool supports the same workflow, with downloads limited to explicitly configured local sessions.

### Patch Changes

- 59a143c: Fetch one page from the registry search API instead of downloading the full catalogue. Like the website, `vgpu registry search` automatically tries semantic suggestions when no keywords match.

  [Migration guide](https://github.com/vercel-labs/vgpu/blob/v0.7.0/docs/migrations/0.7.0.docs.md).

- a248c0c: Update the shader debugging guide bundled with the CLI and MCP to point to the transmission example in `apps/docs/registry/examples/`.
- Updated dependencies [caef491]
  - @vgpu/core@0.7.0
  - @vgpu/adapter-mock@0.7.0
  - @vgpu/adapter-node@0.7.0
  - @vgpu/wgsl@0.7.0
  - @vgpu/wgsl-std@0.7.0

## 0.7.0-rc.1

### Patch Changes

- 59a143c: Fetch one page from the registry search API instead of downloading the full catalogue. Like the website, `vgpu registry search` automatically tries semantic suggestions when no keywords match.

  [Migration guide](https://github.com/vercel-labs/vgpu/blob/v0.7.0-rc.1/docs/migrations/0.7.0.docs.md).

  - @vgpu/core@0.7.0-rc.1
  - @vgpu/wgsl@0.7.0-rc.1
  - @vgpu/wgsl-std@0.7.0-rc.1
  - @vgpu/adapter-node@0.7.0-rc.1
  - @vgpu/adapter-mock@0.7.0-rc.1

## 0.7.0-rc.0

### Minor Changes

- 4c7a8a6: Use `vgpu registry search`, `show`, `cat` and `pull` to find shader techniques and scenes, inspect source, and copy a verified tree including its primitive dependencies. The `registry` MCP tool supports the same workflow, with downloads limited to explicitly configured local sessions.

### Patch Changes

- a248c0c: Update the shader debugging guide bundled with the CLI and MCP to point to the transmission example in `apps/docs/registry/examples/`.
- Updated dependencies [caef491]
  - @vgpu/core@0.7.0-rc.0
  - @vgpu/adapter-mock@0.7.0-rc.0
  - @vgpu/adapter-node@0.7.0-rc.0
  - @vgpu/wgsl@0.7.0-rc.0
  - @vgpu/wgsl-std@0.7.0-rc.0

## 0.6.0

### Minor Changes

- b2d4038: Stop draws and captured-resource subscriptions from retaining abandoned render bundles, detach stale or failed recordings, and add synchronous idempotent `Bundle.dispose()` for deterministic facade release. Disposal does not destroy borrowed resources or revoke a native render bundle handle saved before disposal.
- 7cb11d3: Unify compute and render pipeline preparation with lazy compute compilation, `Compute.compile()` / `compileSync()`, and frame-owned `computePass()` dispatches. Capture managed uniform values per direct frame draw/dispatch. Surface native compute validation, validate dispatch counts and workgroup limits, and wait for synchronous pipeline validation before resolving asynchronous preparation.

  [Migration guide](https://github.com/vercel-labs/vgpu/blob/v0.6.0/docs/migrations/0.6.0.docs.md).

- 018410e: Fix abandoned Draw, Effect, and Compute retention and add optional `dispose()` methods with exact disposed-consumer diagnostics. Disposal releases consumer state without destroying borrowed resources or invalidating native work already encoded or saved, while managed bundles recorded from the consumer become stale. Letting a consumer be collected without disposing it leaves its retained bundles valid through independent resource snapshots. Raw `GPUBuffer` and `GPUBufferBinding` buffer bindings now reject checkably invalid usage and byte ranges at `set()`, keeping the previous binding, and bind a snapshot of the canonical `{ buffer, offset, size }` range; tracked Buffer, Uniform-like, and provider bindings add the same checkable range validation while retaining synchronous usage validation. Compute rejects writable aliases by underlying allocation, including a tracked Buffer bound beside its raw `GPUBuffer`, and compatible generated texture views are reused without changing `Texture.createView()` freshness. Bundled Draw, Effect, and Compute documentation covers the new lifetime and binding behavior.

  [Migration guide](https://github.com/vercel-labs/vgpu/blob/v0.6.0/docs/migrations/0.6.0.docs.md).

- bc81b4e: Reject async and thenable `frame` / `frameLoop` callbacks before their frame is implicitly submitted. Inferred Promise and PromiseLike returns are rejected by the public types, while runtime checks protect JavaScript and callbacks whose return type was erased.

  [Migration guide](https://github.com/vercel-labs/vgpu/blob/v0.6.0/docs/migrations/0.6.0.docs.md).

- 333ccf3: `Gpu` now exposes `readonly lost: Promise<GPUDeviceLostInfo>`, a loss-only notification. The promise keeps one identity, never rejects, and resolves once with the native `GPUDeviceLostInfo` when vgpu observes native device loss while the gpu is active. vgpu stops every running `frameLoop` before `gpu.lost` handlers run, so no tick runs or throws after vgpu observes the loss. Loss does not dispose the gpu, destroy its resources, deliver anything to `gpu.onError`, or recover the device: create a new `Gpu` with `init()`, recreate its resources, and restart the loop.

  `gpu.dispose()` remains your own teardown, not a loss. Disposing before vgpu observes a loss leaves `gpu.lost` pending; disposing after keeps its resolved value; disposing a gpu from `initFromDevice(device)` still never destroys the borrowed device. A borrowed device destroyed by its owner while the wrapper is active counts as a loss, with `reason: "destroyed"`. `gpu.settled()` never waits for `gpu.lost`.

  After an observed loss, every factory, `clock(gpu)`, `frame(gpu)`, and `frameLoop(gpu, cb)` throw `VGPU-DEVICE-LOST` at the call, before the frame clock advances or surface auto-resize runs. A manual `frame(gpu)` that was open at the time is not canceled: its `submit()` still throws `VGPU-DEVICE-LOST` until `gpu.dispose()` cancels it. The `VGPU-DEVICE-LOST` error raised by `@vgpu/core` now carries the fix "Create a new Gpu with init(), then recreate its resources and restart the loop."

  The implicit submit of `frame(gpu, cb)` and `frameLoop` ticks no longer swallows `VGPU-DEVICE-LOST` or `VGPU-DEVICE-DISPOSED`: any error it throws now escapes the call, and a loop tick that fails this way stops the loop and rethrows. Calling `gpu.dispose()` inside a callback still cancels the open frame, so its implicit submit stays a no-op.

  [Migration guide](https://github.com/vercel-labs/vgpu/blob/v0.6.0/docs/migrations/0.6.0.docs.md).

- d5ea651: Renderer shaders are now prepared ahead of time. `draw(gpu, { shader })`, `effect(gpu, source)`, and
  `compute(gpu, source)` accept only a prepared `ShaderSource` (`version: 2`): the final WGSL plus its
  `reflection`, a `sourceChecksum`, and a `producer`. The renderer validates that metadata before a
  draw, effect, or compute uses it and never parses WGSL, so prepared-only browser consumers that
  import `.wgsl` files and do not call `prepareShader()` at runtime no longer ship the WGSL scanner,
  parser, or reflection.

  Prepared artifacts from the loaders and from `prepareShader()` are deeply immutable: the root,
  `reflection`, `functionExports`, and every nested object and array are frozen. The renderer fully
  validates an immutable artifact (checksum and reflection) the first time a draw, effect, or compute
  uses it and then reuses that validated, device-independent snapshot for later draws, effects, and
  computes built from the same artifact, on any gpu, so large scenes no longer pay validation cost per
  draw. Each draw, effect, and compute keeps its own label, `set` values, and binding assignments;
  existing pipeline, shader-module, and layout caches and explicitly shared resources behave as before.
  Artifacts whose consumed data is not entirely frozen — such as a `structuredClone` or JSON copy, an
  object spread, a root-only `Object.freeze`, or a typical hand-built object — are still accepted and
  revalidated on every creation, as before; vgpu never freezes or retains them and only skips
  rehashing `wgsl` text that is unchanged since the previous creation, while still comparing the
  supplied `sourceChecksum`. Reuse is per artifact, so use one artifact per source revision: a new or
  rebuilt artifact (including after HMR) is validated on its own first use. The reuse cache is weakly
  keyed by the artifact and keeps no global registry; draws, effects, and computes still hold the
  metadata they use until `dispose()`, collection is not deterministic, and GPU resource disposal is
  unchanged.
  `prepareShader()` still copies supplied `functionExports` and never freezes the caller's arrays.

  The `@vgpu/wgsl` Vite and webpack/Turbopack loaders emit prepared ESM modules for every `.wgsl`
  import — ordinary leaf files included, with `functionExports: []`. Generated modules never import
  the WGSL parser. For eligible reflections, a bounded conservative estimate that requires distinct
  substantial uniform layouts can select compact metadata decoded by a small parser-free helper;
  Vite and webpack can also share private,
  independently reachable encoded metadata modules. Compact and literal forms export the same full
  own-data `ShaderSource` v2 object, while small inputs, bounded-work cases, and estimates that do not
  justify packing fall back to the literal form. Final bundler compression can vary, so compact
  selection estimates savings rather than guaranteeing them. The decoder, generated metadata modules,
  and requests are private implementation details, not author APIs, and require no extra configuration.

  Because leaf files are now reflected at build time, reflection-detectable parse and layout errors
  (for example a `bool` in a uniform struct, `VGPU-WGSL-REFLECT-BOOL-HOST-SHAREABLE`) fail the build
  instead of surfacing at runtime. Loaders still do not run device validation; keep
  `npx vgpu check --require-validation` as the WGSL gate. When an import names a missing WGSL file,
  `resolveShader()` reports the missing candidate paths through its existing `onDependency` callback
  before `VGPU-WGSL-RES-NOTFOUND`, allowing Vite and webpack watch builds to rebuild after the file is
  restored; successful dependency reporting is unchanged.

  The new `prepareShader(source, path?)` from `@vgpu/wgsl/prepare` builds a prepared artifact at
  runtime from a WGSL string, a `resolveShader()` result, or a legacy v1 asset, preserving
  `functionExports` from object input. `ShaderReflection`, the type of `ShaderSource.reflection`, is
  now exported from `@vgpu/wgsl`, `vgpu`, `vgpu/node`, `vgpu/mock`, and `vgpu/client`.

  Renderers report unprepared or incompatible input synchronously:

  - `VGPU-SHADER-SOURCE-UNPREPARED` for a raw WGSL string or a `version: 1` artifact.
  - `VGPU-SHADER-SOURCE-VERSION` for any other integer `version`; the message names the received and
    supported versions and, when present, the artifact's `producer`.
  - `VGPU-SHADER-SOURCE-INVALID` for a missing or malformed field, inconsistent reflection, or a
    `sourceChecksum` that does not match `wgsl`.

  The checksum detects accidental replacement of `wgsl`; it does not authenticate an artifact or prove
  that its reflection matches the WGSL. Prepared metadata is trusted: produce it with the loaders or
  `prepareShader()` and never hand-edit it.

  Unchanged: `reflectSource()` and `compile()` keep their string contracts (`compile()` still returns
  a `ResolvedShader`, which is not a renderer input), native `device.createShaderModule({ code })`
  calls still take strings, and `vgpu/three` still accepts raw strings, structural
  `{ wgsl, functionExports }` objects, and v1 artifacts.

  [Migration guide](https://github.com/vercel-labs/vgpu/blob/v0.6.0/docs/migrations/0.6.0.docs.md).

- a332125: Rebuild `vgpu/scene` around material-independent scene composition: CPU transform math, parent/child groups, external hierarchy evaluation, fixed-capacity typed instances, and camera functions that operate on application-owned state. Geometry recipes remain available.

  Add `vgpu/scene/gpu` to publish instance matrices and custom attributes as an instanced vertex stream, borrowing an existing mesh. Add pure `@vgpu/wgsl-std/scene` helpers for world matrices, positions, directions, and normals. Shaders own their resources and binding locations; applications connect uniforms by name and choose their own shading and passes.

  Remove the previous mesh, material, light, camera-node, and orbit-control abstractions. This is a breaking pre-1.0 API revision.

  [Migration guide](https://github.com/vercel-labs/vgpu/blob/v0.6.0/docs/migrations/0.6.0.docs.md).

- 7d51e9d: Make automatic shader entry selection consistent across vertex, fragment, and compute stages.
  Explicit selections are validated and take priority. A sole entry works with any name. With
  multiple entries of a stage, prefer `vs_main`, `fs_main`, or `cs_main` respectively; if that name
  is absent, retain the first entry of the stage. These are vgpu conventions, not WGSL requirements.

  Add `effect(gpu, source, { entry: { fragment: "name" } })` to select a fragment explicitly.
  Selection is fixed at construction and determines resource layouts as well as the compiled entry.

  [Migration guide](https://github.com/vercel-labs/vgpu/blob/v0.6.0/docs/migrations/0.6.0.docs.md).

- 13aa182: Reject canvas `Surface` objects passed to Draw, Effect, or Compute input bindings. Constructor `set` options and later `set()` calls now throw `VGPU-SURFACE-NOT-BINDABLE` before acquiring the current presentation texture; surfaces remain supported as render destinations.

  [Migration guide](https://github.com/vercel-labs/vgpu/blob/v0.6.0/docs/migrations/0.6.0.docs.md).

- e843185: Add opt-in depth and MSAA to canvas surfaces, so depth-tested, antialiased 3D — including `vgpu/scene` instance geometry — renders straight to the canvas without an offscreen target and present pass. `surface(gpu, canvas, { depth, msaa })` accepts `depth: true` (`"depth24plus"`) or an explicit depth-aspect format (`"depth16unorm"`, `"depth24plus"`, `"depth24plus-stencil8"`, `"depth32float"`, `"depth32float-stencil8"`, subject to native features), and `msaa: true` or `4` for four samples. Invalid values throw the new `VGPU-SURFACE-DEPTH-INVALID` and `VGPU-SURFACE-MSAA-INVALID`. `surface.depth` is an owned texture, stable until resize or dispose; the MSAA color attachment is private and resolves into `surface.color`, which remains the single-sample current canvas texture. `compile(surface)`, `compileSync(surface)`, Draw `targets`, and `bundle(gpu, { target: surface }, ...)` prepare against the configured format, depth format, and sample count without acquiring a canvas texture.

  Surface resize now prepares replacement attachments before committing the new canvas size, DPR, and attachments together, then notifies and destroys the old attachments. A synchronous allocation failure destroys partial replacements and leaves the previous size, DPR, and attachments in place; a throwing listener no longer stops later listeners or the old-attachment cleanup, and its error is rethrown afterwards. Resizing the same surface from any replacement notification throws `VGPU-SURFACE-RESIZE-REENTRANT`. Direct `canvas.width`/`height` writes between frames reconcile owned attachments at the next frame boundary before user encoding, without public `onResize` callbacks; the pass descriptor also reconciles later writes before acquiring the canvas texture. Resize before encoding commands that use the attachments. `dispose()` destroys owned attachments even when an `onDestroy` listener throws.

- 21026b7: Prepare pipelines and render bundles against a live `Surface` outside a frame. `Draw`/`Effect` `compile()` and `compileSync()`, Draw constructor `targets`, and `bundle(gpu, { target: surface }, ...)` now read the surface's configured render signature — its `format`, configured depth format, and sample count — without acquiring a canvas texture, reading or allocating attachments, resizing the canvas, or submitting work. A surface and the equivalent explicit signature share cached pipelines, and size-only resizes keep compiled pipelines and recorded bundles valid. Preparing against a disposed surface still throws `VGPU-SURFACE-DISPOSED`; drawing to a surface outside a frame still throws `VGPU-SURFACE-NOT-IN-FRAME`, now with a fix that points to the accepted preparation calls.

### Patch Changes

- eedcb29: Preserve authored Blender skill resources during documentation generation and route the vgpu skill to portable modeling, baking, and runtime validation guidance.
- b617aa8: Avoid redundant persistent-buffer uploads for managed uniforms used by frame draws and compute dispatches. `set()` still validates and packs values immediately; frames upload their captured values in batches, and one-shot draws/dispatches upload pending persistent values only when needed. Uniforms recorded in render bundles remain live, as do shared uniform buffers whose implementation-level buffer handles have been exposed. Storage and explicit buffer writes keep their existing behavior.
- b6ec97a: Guide agents to consider an optional numerical library for quaternion interpolation, spatial
  queries and procedural motion when using vgpu. The skill preserves existing project dependencies
  and routes integration examples through the installed CLI's documentation.
- 4c2e627: `geometry(gpu, { indices })` now accepts an odd-length (or otherwise non-4-byte-multiple) `Uint16Array`. Previously the owned index buffer's initial upload failed natively with "size is not a multiple of 4 bytes". Only that initial upload is zero-padded to a 4-byte multiple; `indexFormat`, `indexCount`, the logical byte length and `writeIndices` bounds are unchanged, so the padding is never drawable or writable. Subarray views upload only their own bytes. The geometry reference now notes that `writeIndices` cannot rewrite the last index of an odd-length array, and that passing an even-length array with an explicit `indexCount` keeps every index rewritable.
- 668aa6e: Correct the compilation and render-bundle guides to query the preferred canvas format before surface creation and use the actual format of existing surfaces. Update examples to pre-warm and record with signatures outside frames, then render canvas content inside frames.
- 6284cf7: Managed uniform `set()` calls whose packed bytes are unchanged no longer start a new frame snapshot revision, so later draws and dispatches in the same frame reuse the snapshot already captured. Storage bindings and live uniforms (recorded into a render bundle, or a `uniforms()` object whose buffer was accessed) are still written on every `set()`. Frame uniform pages are now pooled and reused across frames with bounded idle retention, and their bind groups are reused by frames that repeat the same draws in the same order, without a whole-cache invalidation scan on frame completion. Raw `GPUBuffer` and `GPUBufferBinding` values set on uniform or storage buffer bindings are now bound as live resources keyed by buffer, offset and size instead of being treated as struct values.
- 929b97f: Document the boundary between scene composition and general CPU math, with checked examples for
  using pmndrs/math matrices in instance collections, external hierarchies, and camera uniforms.
  The CLI documentation explains representation, projection, ownership, and explicit update rules.
- e21ecee: Route 3D scene tasks from the public skill to a dedicated `scene.md` reference. Keep scene
  composition and optional numerical-library guidance in that reference so it can evolve
  independently of the main skill. Preserve the authored reference during skill regeneration.
- f8f9f7e: `gpu.settled()` now snapshots queue work already submitted when it is called while preserving its resolve-only result and existing tracked error deliveries. Fulfillment can take longer and remains a completion signal, not a successful-execution guarantee. If a queue's `onSubmittedWorkDone()` throws synchronously, `compute.dispatch()` has already submitted its work and now reports one `VGPU-COMPUTE-VALIDATION` with `where: "<label>.completion"` through `gpu.onError` instead of throwing after submission.
- 7670671: Reduce CPU work when encoding unchanged draws, effects, and computes with identity-bound resources. In 0.6.0-rc.1 every encode repeated work whose result could not have changed: lifetime maintenance on each bind group cache hit, up to three full binding verifications, and rebuilt bind group keys.

  Draws, effects, and computes now share three improvements. A cache hit only records recency instead of running lifetime maintenance, and abandoned consumers are still reclaimed. An unchanged consumer reuses its last passing binding verification until a binding changes, a layout is replaced, a group is claimed, or a tracked resource is destroyed. Static bind groups reuse their precomputed keys.

  Draws and effects also reuse their pipeline key for each target while the target signature, pipeline layout, and geometry primitive state still match. The pipeline cache is still consulted on every encode, so delayed pipeline validation failures and disposal errors surface as before.

  Behavior is unchanged: destroying a bound resource still fails the next encode with `VGPU-R1-BINDING-DESTROYED`, managed, shared, and JS-owned uniform values continue to update and capture as before, and bundle staleness, per-consumer bind group bounds, and weak consumer lifetimes are preserved.

- a5833da: `@vgpu/wgsl/next` adds `wgslTurbopackRule(options?)`, a Node configuration helper that returns a
  complete Next.js Turbopack rule for `"*.wgsl"`. It resolves the loader from its own `@vgpu/wgsl`
  installation and adds a content hash of the installed compiler files — `package.json`, the shipped
  metadata anchor, and every published `dist` JavaScript file — to the loader options when Next
  evaluates the config. Turbopack keys loader output on those options, so a restored `.next/cache`
  rebuilds shader output after the compiler changes, while an unchanged installation keeps its warm
  cache. `options.minify` uses the raw loader's vocabulary and defaults. Unlike the raw loader, the
  helper rejects unknown or mistyped options with `VGPU-WGSL-NEXT-OPTIONS` and invalid identifier
  modes with `VGPU-WGSL-MINIFY-IDENTIFIERS`; it throws `VGPU-WGSL-CACHE-IDENTITY` when its installation's
  compiler files cannot be read or are inconsistent. The helper configures Turbopack only, does not
  depend on or import `next`, and is not re-exported from browser entrypoints.

  `@vgpu/wgsl/loader-webpack` keeps its public specifier, default export, and supported options.
  Its output is the prepared `ShaderSource` v2 format introduced in this release; applications
  upgrading from 0.5.0 must rebuild their shaders. It now
  registers the same compiler files on every run, before metadata requests, ordinary leaves, or shader
  errors end the transform: through `addBuildDependency()` in webpack, and through `addDependency()` in
  Turbopack or contexts without build dependencies. Shader dependency and missing-import registration
  are unchanged. Contexts with neither hook still transform. A compiler inventory failure throws
  `VGPU-WGSL-CACHE-IDENTITY` (`where: "wgslWebpackLoader"`). The public specifier now
  resolves to a new internal file that re-exports the same loader; the previous file still ships.

  Webpack's default managed-package snapshot trusts an installed package's `name@version` instead of
  hashing internal files. The authentic 0.5.0 `require.resolve()` upgrade rebuilt exact v2 with its
  cache retained because the public resolved target changed; a separate disposable bare-rule replay
  also rebuilt when the candidate manifest version changed. A bare same-version replacement stayed on
  v1 even with the new build dependencies. Workspace symlinks observed same-version compiler edits
  and recovery.

  The retained-cache matrix passes on Next 16.3.3: the authentic resolved-rule upgrade and the
  bare-rule-to-helper migration both rebuilt exact v2 without deleting the cache. Stable Next 15.5
  cannot enable Turbopack's persistent cache — 15.5.25 rejects
  `experimental.turbopackPersistentCaching: true` with `CanaryOnlyError` — while builds, config types,
  and dev edit/delete/recreate recovery pass there.

  The bundled Next.js guide and loader reference now use `wgslTurbopackRule()` for Turbopack, require
  a direct `@vgpu/wgsl` dependency for JavaScript tooling imports, distinguish Next 15 and 16 bundler
  defaults, and replace the previous blanket `addDependency()` claim with Next 16.3.3 behavior.

  [Migration guide](https://github.com/vercel-labs/vgpu/blob/v0.6.0/docs/migrations/0.6.0.docs.md).

- Updated dependencies [a617198]
- Updated dependencies [7cb11d3]
- Updated dependencies [333ccf3]
- Updated dependencies [d5ea651]
- Updated dependencies [a332125]
- Updated dependencies [a5833da]
  - @vgpu/wgsl@0.6.0
  - @vgpu/core@0.6.0
  - @vgpu/wgsl-std@0.6.0
  - @vgpu/adapter-mock@0.6.0
  - @vgpu/adapter-node@0.6.0

## 0.6.0-rc.2

### Patch Changes

- 4c2e627: `geometry(gpu, { indices })` now accepts an odd-length (or otherwise non-4-byte-multiple) `Uint16Array`. Previously the owned index buffer's initial upload failed natively with "size is not a multiple of 4 bytes". Only that initial upload is zero-padded to a 4-byte multiple; `indexFormat`, `indexCount`, the logical byte length and `writeIndices` bounds are unchanged, so the padding is never drawable or writable. Subarray views upload only their own bytes. The geometry reference now notes that `writeIndices` cannot rewrite the last index of an odd-length array, and that passing an even-length array with an explicit `indexCount` keeps every index rewritable.
- 7670671: Reduce CPU work when encoding unchanged draws, effects, and computes with identity-bound resources. In 0.6.0-rc.1 every encode repeated work whose result could not have changed: lifetime maintenance on each bind group cache hit, up to three full binding verifications, and rebuilt bind group keys.

  Draws, effects, and computes now share three improvements. A cache hit only records recency instead of running lifetime maintenance, and abandoned consumers are still reclaimed. An unchanged consumer reuses its last passing binding verification until a binding changes, a layout is replaced, a group is claimed, or a tracked resource is destroyed. Static bind groups reuse their precomputed keys.

  Draws and effects also reuse their pipeline key for each target while the target signature, pipeline layout, and geometry primitive state still match. The pipeline cache is still consulted on every encode, so delayed pipeline validation failures and disposal errors surface as before.

  Behavior is unchanged: destroying a bound resource still fails the next encode with `VGPU-R1-BINDING-DESTROYED`, managed, shared, and JS-owned uniform values continue to update and capture as before, and bundle staleness, per-consumer bind group bounds, and weak consumer lifetimes are preserved.

  - @vgpu/core@0.6.0-rc.2
  - @vgpu/wgsl@0.6.0-rc.2
  - @vgpu/wgsl-std@0.6.0-rc.2
  - @vgpu/adapter-node@0.6.0-rc.2
  - @vgpu/adapter-mock@0.6.0-rc.2

## 0.6.0-rc.1

### Minor Changes

- 018410e: Fix abandoned Draw, Effect, and Compute retention and add optional `dispose()` methods with exact disposed-consumer diagnostics. Disposal releases consumer state without destroying borrowed resources or invalidating native work already encoded or saved, while managed bundles recorded from the consumer become stale. Letting a consumer be collected without disposing it leaves its retained bundles valid through independent resource snapshots. Raw `GPUBuffer` and `GPUBufferBinding` buffer bindings now reject checkably invalid usage and byte ranges at `set()`, keeping the previous binding, and bind a snapshot of the canonical `{ buffer, offset, size }` range; tracked Buffer, Uniform-like, and provider bindings add the same checkable range validation while retaining synchronous usage validation. Compute rejects writable aliases by underlying allocation, including a tracked Buffer bound beside its raw `GPUBuffer`, and compatible generated texture views are reused without changing `Texture.createView()` freshness. Bundled Draw, Effect, and Compute documentation covers the new lifetime and binding behavior.

  [Migration guide](https://github.com/vercel-labs/vgpu/blob/v0.6.0-rc.1/docs/migrations/0.6.0.docs.md).

- d5ea651: Renderer shaders are now prepared ahead of time. `draw(gpu, { shader })`, `effect(gpu, source)`, and
  `compute(gpu, source)` accept only a prepared `ShaderSource` (`version: 2`): the final WGSL plus its
  `reflection`, a `sourceChecksum`, and a `producer`. The renderer validates that metadata before a
  draw, effect, or compute uses it and never parses WGSL, so prepared-only browser consumers that
  import `.wgsl` files and do not call `prepareShader()` at runtime no longer ship the WGSL scanner,
  parser, or reflection.

  Prepared artifacts from the loaders and from `prepareShader()` are deeply immutable: the root,
  `reflection`, `functionExports`, and every nested object and array are frozen. The renderer fully
  validates an immutable artifact (checksum and reflection) the first time a draw, effect, or compute
  uses it and then reuses that validated, device-independent snapshot for later draws, effects, and
  computes built from the same artifact, on any gpu, so large scenes no longer pay validation cost per
  draw. Each draw, effect, and compute keeps its own label, `set` values, and binding assignments;
  existing pipeline, shader-module, and layout caches and explicitly shared resources behave as before.
  Artifacts whose consumed data is not entirely frozen — such as a `structuredClone` or JSON copy, an
  object spread, a root-only `Object.freeze`, or a typical hand-built object — are still accepted and
  revalidated on every creation, as before; vgpu never freezes or retains them and only skips
  rehashing `wgsl` text that is unchanged since the previous creation, while still comparing the
  supplied `sourceChecksum`. Reuse is per artifact, so use one artifact per source revision: a new or
  rebuilt artifact (including after HMR) is validated on its own first use. The reuse cache is weakly
  keyed by the artifact and keeps no global registry; draws, effects, and computes still hold the
  metadata they use until `dispose()`, collection is not deterministic, and GPU resource disposal is
  unchanged.
  `prepareShader()` still copies supplied `functionExports` and never freezes the caller's arrays.

  The `@vgpu/wgsl` Vite and webpack/Turbopack loaders emit prepared ESM modules for every `.wgsl`
  import — ordinary leaf files included, with `functionExports: []`. Generated modules never import
  the WGSL parser. For eligible reflections, a bounded conservative estimate that requires distinct
  substantial uniform layouts can select compact metadata decoded by a small parser-free helper;
  Vite and webpack can also share private,
  independently reachable encoded metadata modules. Compact and literal forms export the same full
  own-data `ShaderSource` v2 object, while small inputs, bounded-work cases, and estimates that do not
  justify packing fall back to the literal form. Final bundler compression can vary, so compact
  selection estimates savings rather than guaranteeing them. The decoder, generated metadata modules,
  and requests are private implementation details, not author APIs, and require no extra configuration.

  Because leaf files are now reflected at build time, reflection-detectable parse and layout errors
  (for example a `bool` in a uniform struct, `VGPU-WGSL-REFLECT-BOOL-HOST-SHAREABLE`) fail the build
  instead of surfacing at runtime. Loaders still do not run device validation; keep
  `npx vgpu check --require-validation` as the WGSL gate. When an import names a missing WGSL file,
  `resolveShader()` reports the missing candidate paths through its existing `onDependency` callback
  before `VGPU-WGSL-RES-NOTFOUND`, allowing Vite and webpack watch builds to rebuild after the file is
  restored; successful dependency reporting is unchanged.

  The new `prepareShader(source, path?)` from `@vgpu/wgsl/prepare` builds a prepared artifact at
  runtime from a WGSL string, a `resolveShader()` result, or a legacy v1 asset, preserving
  `functionExports` from object input. `ShaderReflection`, the type of `ShaderSource.reflection`, is
  now exported from `@vgpu/wgsl`, `vgpu`, `vgpu/node`, `vgpu/mock`, and `vgpu/client`.

  Renderers report unprepared or incompatible input synchronously:

  - `VGPU-SHADER-SOURCE-UNPREPARED` for a raw WGSL string or a `version: 1` artifact.
  - `VGPU-SHADER-SOURCE-VERSION` for any other integer `version`; the message names the received and
    supported versions and, when present, the artifact's `producer`.
  - `VGPU-SHADER-SOURCE-INVALID` for a missing or malformed field, inconsistent reflection, or a
    `sourceChecksum` that does not match `wgsl`.

  The checksum detects accidental replacement of `wgsl`; it does not authenticate an artifact or prove
  that its reflection matches the WGSL. Prepared metadata is trusted: produce it with the loaders or
  `prepareShader()` and never hand-edit it.

  Unchanged: `reflectSource()` and `compile()` keep their string contracts (`compile()` still returns
  a `ResolvedShader`, which is not a renderer input), native `device.createShaderModule({ code })`
  calls still take strings, and `vgpu/three` still accepts raw strings, structural
  `{ wgsl, functionExports }` objects, and v1 artifacts.

  [Migration guide](https://github.com/vercel-labs/vgpu/blob/v0.6.0-rc.1/docs/migrations/0.6.0.docs.md).

### Patch Changes

- 6284cf7: Managed uniform `set()` calls whose packed bytes are unchanged no longer start a new frame snapshot revision, so later draws and dispatches in the same frame reuse the snapshot already captured. Storage bindings and live uniforms (recorded into a render bundle, or a `uniforms()` object whose buffer was accessed) are still written on every `set()`. Frame uniform pages are now pooled and reused across frames with bounded idle retention, and their bind groups are reused by frames that repeat the same draws in the same order, without a whole-cache invalidation scan on frame completion. Raw `GPUBuffer` and `GPUBufferBinding` values set on uniform or storage buffer bindings are now bound as live resources keyed by buffer, offset and size instead of being treated as struct values.
- a5833da: `@vgpu/wgsl/next` adds `wgslTurbopackRule(options?)`, a Node configuration helper that returns a
  complete Next.js Turbopack rule for `"*.wgsl"`. It resolves the loader from its own `@vgpu/wgsl`
  installation and adds a content hash of the installed compiler files — `package.json`, the shipped
  metadata anchor, and every published `dist` JavaScript file — to the loader options when Next
  evaluates the config. Turbopack keys loader output on those options, so a restored `.next/cache`
  rebuilds shader output after the compiler changes, while an unchanged installation keeps its warm
  cache. `options.minify` uses the raw loader's vocabulary and defaults. Unlike the raw loader, the
  helper rejects unknown or mistyped options with `VGPU-WGSL-NEXT-OPTIONS` and invalid identifier
  modes with `VGPU-WGSL-MINIFY-IDENTIFIERS`; it throws `VGPU-WGSL-CACHE-IDENTITY` when its installation's
  compiler files cannot be read or are inconsistent. The helper configures Turbopack only, does not
  depend on or import `next`, and is not re-exported from browser entrypoints.

  `@vgpu/wgsl/loader-webpack` keeps its public specifier, default export, and supported options.
  Its output is the prepared `ShaderSource` v2 format introduced in this release; applications
  upgrading from 0.5.0 must rebuild their shaders. It now
  registers the same compiler files on every run, before metadata requests, ordinary leaves, or shader
  errors end the transform: through `addBuildDependency()` in webpack, and through `addDependency()` in
  Turbopack or contexts without build dependencies. Shader dependency and missing-import registration
  are unchanged. Contexts with neither hook still transform. A compiler inventory failure throws
  `VGPU-WGSL-CACHE-IDENTITY` (`where: "wgslWebpackLoader"`). The public specifier now
  resolves to a new internal file that re-exports the same loader; the previous file still ships.

  Webpack's default managed-package snapshot trusts an installed package's `name@version` instead of
  hashing internal files. The authentic 0.5.0 `require.resolve()` upgrade rebuilt exact v2 with its
  cache retained because the public resolved target changed; a separate disposable bare-rule replay
  also rebuilt when the candidate manifest version changed. A bare same-version replacement stayed on
  v1 even with the new build dependencies. Workspace symlinks observed same-version compiler edits
  and recovery.

  The retained-cache matrix passes on Next 16.3.3: the authentic resolved-rule upgrade and the
  bare-rule-to-helper migration both rebuilt exact v2 without deleting the cache. Stable Next 15.5
  cannot enable Turbopack's persistent cache — 15.5.25 rejects
  `experimental.turbopackPersistentCaching: true` with `CanaryOnlyError` — while builds, config types,
  and dev edit/delete/recreate recovery pass there.

  The bundled Next.js guide and loader reference now use `wgslTurbopackRule()` for Turbopack, require
  a direct `@vgpu/wgsl` dependency for JavaScript tooling imports, distinguish Next 15 and 16 bundler
  defaults, and replace the previous blanket `addDependency()` claim with Next 16.3.3 behavior.

  [Migration guide](https://github.com/vercel-labs/vgpu/blob/v0.6.0-rc.1/docs/migrations/0.6.0.docs.md).

- Updated dependencies [d5ea651]
- Updated dependencies [a5833da]
  - @vgpu/wgsl@0.6.0-rc.1
  - @vgpu/core@0.6.0-rc.1
  - @vgpu/adapter-mock@0.6.0-rc.1
  - @vgpu/adapter-node@0.6.0-rc.1
  - @vgpu/wgsl-std@0.6.0-rc.1

## 0.6.0-rc.0

### Minor Changes

- b2d4038: Stop draws and captured-resource subscriptions from retaining abandoned render bundles, detach stale or failed recordings, and add synchronous idempotent `Bundle.dispose()` for deterministic facade release. Disposal does not destroy borrowed resources or revoke a native render bundle handle saved before disposal.
- 7cb11d3: Unify compute and render pipeline preparation with lazy compute compilation, `Compute.compile()` / `compileSync()`, and frame-owned `computePass()` dispatches. Capture managed uniform values per direct frame draw/dispatch. Surface native compute validation, validate dispatch counts and workgroup limits, and wait for synchronous pipeline validation before resolving asynchronous preparation.

  [Migration guide](https://github.com/vercel-labs/vgpu/blob/v0.6.0-rc.0/docs/migrations/0.6.0.docs.md).

- bc81b4e: Reject async and thenable `frame` / `frameLoop` callbacks before their frame is implicitly submitted. Inferred Promise and PromiseLike returns are rejected by the public types, while runtime checks protect JavaScript and callbacks whose return type was erased.

  [Migration guide](https://github.com/vercel-labs/vgpu/blob/v0.6.0-rc.0/docs/migrations/0.6.0.docs.md).

- 333ccf3: `Gpu` now exposes `readonly lost: Promise<GPUDeviceLostInfo>`, a loss-only notification. The promise keeps one identity, never rejects, and resolves once with the native `GPUDeviceLostInfo` when vgpu observes native device loss while the gpu is active. vgpu stops every running `frameLoop` before `gpu.lost` handlers run, so no tick runs or throws after vgpu observes the loss. Loss does not dispose the gpu, destroy its resources, deliver anything to `gpu.onError`, or recover the device: create a new `Gpu` with `init()`, recreate its resources, and restart the loop.

  `gpu.dispose()` remains your own teardown, not a loss. Disposing before vgpu observes a loss leaves `gpu.lost` pending; disposing after keeps its resolved value; disposing a gpu from `initFromDevice(device)` still never destroys the borrowed device. A borrowed device destroyed by its owner while the wrapper is active counts as a loss, with `reason: "destroyed"`. `gpu.settled()` never waits for `gpu.lost`.

  After an observed loss, every factory, `clock(gpu)`, `frame(gpu)`, and `frameLoop(gpu, cb)` throw `VGPU-DEVICE-LOST` at the call, before the frame clock advances or surface auto-resize runs. A manual `frame(gpu)` that was open at the time is not canceled: its `submit()` still throws `VGPU-DEVICE-LOST` until `gpu.dispose()` cancels it. The `VGPU-DEVICE-LOST` error raised by `@vgpu/core` now carries the fix "Create a new Gpu with init(), then recreate its resources and restart the loop."

  The implicit submit of `frame(gpu, cb)` and `frameLoop` ticks no longer swallows `VGPU-DEVICE-LOST` or `VGPU-DEVICE-DISPOSED`: any error it throws now escapes the call, and a loop tick that fails this way stops the loop and rethrows. Calling `gpu.dispose()` inside a callback still cancels the open frame, so its implicit submit stays a no-op.

  [Migration guide](https://github.com/vercel-labs/vgpu/blob/v0.6.0-rc.0/docs/migrations/0.6.0.docs.md).

- a332125: Rebuild `vgpu/scene` around material-independent scene composition: CPU transform math, parent/child groups, external hierarchy evaluation, fixed-capacity typed instances, and camera functions that operate on application-owned state. Geometry recipes remain available.

  Add `vgpu/scene/gpu` to publish instance matrices and custom attributes as an instanced vertex stream, borrowing an existing mesh. Add pure `@vgpu/wgsl-std/scene` helpers for world matrices, positions, directions, and normals. Shaders own their resources and binding locations; applications connect uniforms by name and choose their own shading and passes.

  Remove the previous mesh, material, light, camera-node, and orbit-control abstractions. This is a breaking pre-1.0 API revision.

  [Migration guide](https://github.com/vercel-labs/vgpu/blob/v0.6.0-rc.0/docs/migrations/0.6.0.docs.md).

- 7d51e9d: Make automatic shader entry selection consistent across vertex, fragment, and compute stages.
  Explicit selections are validated and take priority. A sole entry works with any name. With
  multiple entries of a stage, prefer `vs_main`, `fs_main`, or `cs_main` respectively; if that name
  is absent, retain the first entry of the stage. These are vgpu conventions, not WGSL requirements.

  Add `effect(gpu, source, { entry: { fragment: "name" } })` to select a fragment explicitly.
  Selection is fixed at construction and determines resource layouts as well as the compiled entry.

  [Migration guide](https://github.com/vercel-labs/vgpu/blob/v0.6.0-rc.0/docs/migrations/0.6.0.docs.md).

- 13aa182: Reject canvas `Surface` objects passed to Draw, Effect, or Compute input bindings. Constructor `set` options and later `set()` calls now throw `VGPU-SURFACE-NOT-BINDABLE` before acquiring the current presentation texture; surfaces remain supported as render destinations.

  [Migration guide](https://github.com/vercel-labs/vgpu/blob/v0.6.0-rc.0/docs/migrations/0.6.0.docs.md).

- e843185: Add opt-in depth and MSAA to canvas surfaces, so depth-tested, antialiased 3D — including `vgpu/scene` instance geometry — renders straight to the canvas without an offscreen target and present pass. `surface(gpu, canvas, { depth, msaa })` accepts `depth: true` (`"depth24plus"`) or an explicit depth-aspect format (`"depth16unorm"`, `"depth24plus"`, `"depth24plus-stencil8"`, `"depth32float"`, `"depth32float-stencil8"`, subject to native features), and `msaa: true` or `4` for four samples. Invalid values throw the new `VGPU-SURFACE-DEPTH-INVALID` and `VGPU-SURFACE-MSAA-INVALID`. `surface.depth` is an owned texture, stable until resize or dispose; the MSAA color attachment is private and resolves into `surface.color`, which remains the single-sample current canvas texture. `compile(surface)`, `compileSync(surface)`, Draw `targets`, and `bundle(gpu, { target: surface }, ...)` prepare against the configured format, depth format, and sample count without acquiring a canvas texture.

  Surface resize now prepares replacement attachments before committing the new canvas size, DPR, and attachments together, then notifies and destroys the old attachments. A synchronous allocation failure destroys partial replacements and leaves the previous size, DPR, and attachments in place; a throwing listener no longer stops later listeners or the old-attachment cleanup, and its error is rethrown afterwards. Resizing the same surface from any replacement notification throws `VGPU-SURFACE-RESIZE-REENTRANT`. Direct `canvas.width`/`height` writes between frames reconcile owned attachments at the next frame boundary before user encoding, without public `onResize` callbacks; the pass descriptor also reconciles later writes before acquiring the canvas texture. Resize before encoding commands that use the attachments. `dispose()` destroys owned attachments even when an `onDestroy` listener throws.

- 21026b7: Prepare pipelines and render bundles against a live `Surface` outside a frame. `Draw`/`Effect` `compile()` and `compileSync()`, Draw constructor `targets`, and `bundle(gpu, { target: surface }, ...)` now read the surface's configured render signature — its `format`, configured depth format, and sample count — without acquiring a canvas texture, reading or allocating attachments, resizing the canvas, or submitting work. A surface and the equivalent explicit signature share cached pipelines, and size-only resizes keep compiled pipelines and recorded bundles valid. Preparing against a disposed surface still throws `VGPU-SURFACE-DISPOSED`; drawing to a surface outside a frame still throws `VGPU-SURFACE-NOT-IN-FRAME`, now with a fix that points to the accepted preparation calls.

### Patch Changes

- eedcb29: Preserve authored Blender skill resources during documentation generation and route the vgpu skill to portable modeling, baking, and runtime validation guidance.
- b617aa8: Avoid redundant persistent-buffer uploads for managed uniforms used by frame draws and compute dispatches. `set()` still validates and packs values immediately; frames upload their captured values in batches, and one-shot draws/dispatches upload pending persistent values only when needed. Uniforms recorded in render bundles remain live, as do shared uniform buffers whose implementation-level buffer handles have been exposed. Storage and explicit buffer writes keep their existing behavior.
- b6ec97a: Guide agents to consider an optional numerical library for quaternion interpolation, spatial
  queries and procedural motion when using vgpu. The skill preserves existing project dependencies
  and routes integration examples through the installed CLI's documentation.
- 668aa6e: Correct the compilation and render-bundle guides to query the preferred canvas format before surface creation and use the actual format of existing surfaces. Update examples to pre-warm and record with signatures outside frames, then render canvas content inside frames.
- 929b97f: Document the boundary between scene composition and general CPU math, with checked examples for
  using pmndrs/math matrices in instance collections, external hierarchies, and camera uniforms.
  The CLI documentation explains representation, projection, ownership, and explicit update rules.
- e21ecee: Route 3D scene tasks from the public skill to a dedicated `scene.md` reference. Keep scene
  composition and optional numerical-library guidance in that reference so it can evolve
  independently of the main skill. Preserve the authored reference during skill regeneration.
- f8f9f7e: `gpu.settled()` now snapshots queue work already submitted when it is called while preserving its resolve-only result and existing tracked error deliveries. Fulfillment can take longer and remains a completion signal, not a successful-execution guarantee. If a queue's `onSubmittedWorkDone()` throws synchronously, `compute.dispatch()` has already submitted its work and now reports one `VGPU-COMPUTE-VALIDATION` with `where: "<label>.completion"` through `gpu.onError` instead of throwing after submission.
- Updated dependencies [a617198]
- Updated dependencies [7cb11d3]
- Updated dependencies [333ccf3]
- Updated dependencies [a332125]
  - @vgpu/wgsl@0.6.0-rc.0
  - @vgpu/core@0.6.0-rc.0
  - @vgpu/wgsl-std@0.6.0-rc.0
  - @vgpu/adapter-mock@0.6.0-rc.0
  - @vgpu/adapter-node@0.6.0-rc.0

## 0.5.0

### Minor Changes

- 588a94e: Unify texture creation around explicit shapes and usage, immutable allocations and explicit mip/region readback. Remove Texture.resize() and Target/Surface read delegates; improve replacement and resource lifetime validation.

  [Migration guide](https://github.com/vercel-labs/vgpu/blob/v0.5.0/docs/migrations/0.5.0.docs.md).

- 632a908: Add public `vgpu native doctor`, `check`, `build`, and `verify` command routing and
  guides for generating self-contained Swift/Metal shader packages. Commands load
  the optional companion lazily; help does not require it or a native toolchain.
  The optional `@vgpu/native` companion is published as a beta in this release;
  its platform and distribution qualifications remain unchanged from rc.1.

  Expose captured WGSL source graphs and authored entry-point declaration spans for
  consistent build-time validation and generation. Imports are resolved once per
  captured graph, and snapshot resolution retains the captured source and edges.

  Breaking changes for this pre-1.0 minor: reflected host-shareable layouts now use
  intrinsic WGSL alignment and size, with `layoutMode: "wgsl-host-shareable-v1"`.
  Read address space from the binding, not the removed
  `HostShareableLayout.addressSpace` field. Code relying on the previous
  `"naga-standard"` mode or padded uniform layout sizes must migrate.

  JavaScript-owned binding values now require the reflected shape, exact component
  counts, and in-range integers instead of silent coercion, truncation, or filling.
  Invalid values produce `VGPU-SET-VALUE-INVALID` with structured reason/path and
  expected/actual details. Binding ownership and stored values are retained when
  candidate validation fails; this is a per-candidate guarantee, not an atomic
  transaction across `set({ a, b })` or a rollback of arbitrary GPU errors. Shared
  uniform updates preserve the previous accepted value on validation failure, and
  half-float packing uses round-to-nearest, ties-to-even.

  Migrate the rendered examples' initial uniform values to the strict contract:
  provide every reflected member, including explicit shader padding, and use
  actual render-target dimensions for initial resolution and bloom texel size.
  Retain partial updates for animation and resizing without resetting their state.

  The strict binding checks and candidate handling add approximately 1.4 KB gzip to
  the measured full client entry; `init-only` is unchanged. The changed WGSL runtime
  modules add approximately 2.8 KB gzip to the tooling entry. Captured-graph modules
  are absent from the measured browser entries. Only the six affected package
  bundle ceilings are updated to the existing 512-byte convention;
  audiences, growth thresholds, and unrelated ceilings are unchanged.

  [Migration guide](https://github.com/vercel-labs/vgpu/blob/v0.5.0/docs/migrations/0.5.0.docs.md).

### Patch Changes

- d163bad: Publish the optional `@vgpu/native` companion as a beta for generating self-contained
  Swift/Metal shader packages through `vgpu native doctor`, `check`, `build`, and `verify`.
  Bundle the pinned, hash-authenticated Tint worker, compiler schemas, C helpers and
  third-party license notices. Installation does not compile or download Tint.
  Expose only the internal `@vgpu/native/cli` protocol consumed by the vgpu CLI; the
  low-level TypeScript generator is not a supported public API.

  [Migration guide](https://github.com/vercel-labs/vgpu/blob/v0.5.0/docs/migrations/0.5.0.docs.md).

- 5c18170: Bundle versioned consumer migration guides in the local docs CLI and MCP corpus. Discover them with `vgpu docs ls /migrations` and read a guide with `vgpu docs cat /migrations/0.5.0.docs.md`. Collect migration instructions from changesets during release preparation instead of relying on standalone repository files.
- Updated dependencies [588a94e]
- Updated dependencies [588a94e]
- Updated dependencies [632a908]
  - @vgpu/core@0.5.0
  - @vgpu/adapter-node@0.5.0
  - @vgpu/wgsl@0.5.0
  - @vgpu/adapter-mock@0.5.0
  - @vgpu/wgsl-std@0.5.0

## 0.5.0-rc.1

### Minor Changes

- 632a908: Add public `vgpu native doctor`, `check`, `build`, and `verify` command routing and
  guides for generating self-contained Swift/Metal shader packages. Commands load
  the optional companion lazily; help does not require it or a native toolchain.
  The `@vgpu/native` companion remains private and unpublished. This changeset does
  not publish it or qualify a release compatibility matrix.

  Expose captured WGSL source graphs and authored entry-point declaration spans for
  consistent build-time validation and generation. Imports are resolved once per
  captured graph, and snapshot resolution retains the captured source and edges.

  Breaking changes for this pre-1.0 minor: reflected host-shareable layouts now use
  intrinsic WGSL alignment and size, with `layoutMode: "wgsl-host-shareable-v1"`.
  Read address space from the binding, not the removed
  `HostShareableLayout.addressSpace` field. Code relying on the previous
  `"naga-standard"` mode or padded uniform layout sizes must migrate.

  JavaScript-owned binding values now require the reflected shape, exact component
  counts, and in-range integers instead of silent coercion, truncation, or filling.
  Invalid values produce `VGPU-SET-VALUE-INVALID` with structured reason/path and
  expected/actual details. Binding ownership and stored values are retained when
  candidate validation fails; this is a per-candidate guarantee, not an atomic
  transaction across `set({ a, b })` or a rollback of arbitrary GPU errors. Shared
  uniform updates preserve the previous accepted value on validation failure, and
  half-float packing uses round-to-nearest, ties-to-even.

  Migrate the rendered examples' initial uniform values to the strict contract:
  provide every reflected member, including explicit shader padding, and use
  actual render-target dimensions for initial resolution and bloom texel size.
  Retain partial updates for animation and resizing without resetting their state.

  The strict binding checks and candidate handling add approximately 1.4 KB gzip to
  the measured full client entry; `init-only` is unchanged. The changed WGSL runtime
  modules add approximately 2.8 KB gzip to the tooling entry. Captured-graph modules
  are absent from the measured browser entries. Only the six affected package
  bundle ceilings are updated to the existing 512-byte convention;
  audiences, growth thresholds, and unrelated ceilings are unchanged.

  This changeset requests the next minor; it does not assign or publish a version.

  [Migration guide](https://github.com/vercel-labs/vgpu/blob/v0.5.0-rc.1/docs/migrations/0.5.0.docs.md).

### Patch Changes

- Publish the optional `@vgpu/native` companion as a beta for generating self-contained
  Swift/Metal shader packages through `vgpu native doctor`, `check`, `build`, and `verify`.
  Bundle the pinned, hash-authenticated Tint worker, compiler schemas, C helpers and
  third-party license notices. Installation does not compile or download Tint.
  Expose only the internal `@vgpu/native/cli` protocol consumed by the vgpu CLI; the
  low-level TypeScript generator is not a supported public API.

  [Migration guide](https://github.com/vercel-labs/vgpu/blob/v0.5.0-rc.1/docs/migrations/0.5.0.docs.md).

- 5c18170: Bundle versioned consumer migration guides in the local docs CLI and MCP corpus. Discover them with `vgpu docs ls /migrations` and read a guide with `vgpu docs cat /migrations/0.5.0.docs.md`. Collect migration instructions from changesets during release preparation instead of relying on standalone repository files.
- Updated dependencies [632a908]
  - @vgpu/wgsl@0.5.0-rc.1
  - @vgpu/core@0.5.0-rc.1
  - @vgpu/adapter-mock@0.5.0-rc.1
  - @vgpu/adapter-node@0.5.0-rc.1
  - @vgpu/wgsl-std@0.5.0-rc.1

## 0.5.0-rc.0

### Minor Changes

- 588a94e: Unify core and public texture creation around explicit `kind`, spatial `size`, array `layers`, and nonempty `usage`. Creation metadata is snapshotted and frozen; mip/sample allocation and additional view formats retain their explicit opt-ins.

  Breaking changes for this pre-1.0 minor: remove `Texture.resize()` and Target/Surface read delegates. Select an attachment, then call `texture.read({ mipLevel: 0, region: "all" })` or `readFloats(options)`. Reads now include every selected layer/slice, support mip-relative crops, and validate usage, sample count, bounds and allocations. Buffer reads are unchanged.

  Texture pairs and Targets prepare replacements before publishing them; synchronous preparation failures preserve the old generation. Destroyed tracked bindings fail early, and bundles capturing destroyed resources become stale. Raw native views retain native lifetime validation. Compute cache entries are isolated from draw entries even when they bind the same resource.

  See `docs/texture-api-migration.md` in the repository for old/new creation, readback, metadata and replacement examples. This changeset requests the next minor; it does not publish or assign a release version.

### Patch Changes

- Updated dependencies [588a94e]
- Updated dependencies [588a94e]
  - @vgpu/core@0.5.0-rc.0
  - @vgpu/adapter-node@0.5.0-rc.0
  - @vgpu/adapter-mock@0.5.0-rc.0
  - @vgpu/wgsl@0.5.0-rc.0
  - @vgpu/wgsl-std@0.5.0-rc.0

## 0.4.1

### Patch Changes

- 01470c5: Make the repository skill a version-neutral router that reads documentation from the project's selected `vgpu` package, keeping agent guidance aligned with the installed stable or prerelease version.
  - @vgpu/core@0.4.1
  - @vgpu/wgsl@0.4.1
  - @vgpu/wgsl-std@0.4.1
  - @vgpu/adapter-node@0.4.1
  - @vgpu/adapter-mock@0.4.1

## 0.4.0

### Minor Changes

- 2d137a4: `frame(gpu, cb)` and `frameLoop(gpu, cb)` now cancel the frame when the callback throws instead of submitting whatever was encoded. A callback that returns still submits once; a callback that throws submits no command buffer, releases the timer/visibility retains its passes took, and rethrows the original error unchanged. A callback that already called `frame.submit()` keeps that submit (the error is rethrown without a cancel attempt), and one that already called `frame.cancel()` stays canceled. The guarantee covers only the frame's command buffer: the clock tick, CPU-side mutations and independent submissions are not rolled back. Manual `frame(gpu)` is unchanged.

  A `frameLoop` tick that throws now also stops the loop properly — the handle is released from the gpu as if `stop()` had been called — instead of leaving a loop that never ticks again registered until `gpu.dispose()`.

  BREAKING CHANGE (pre-1.0): code that relied on a throwing callback still presenting its partial frame must now submit explicitly before rethrowing:

  ```ts
  frame(gpu, (currentFrame) => {
    try {
      encode(currentFrame);
    } catch (error) {
      currentFrame.submit();
      throw error;
    }
  });
  ```

- 8b2282c: Add the `vgpu/three` adapter for calling resolved WGSL function exports from three.js TSL, including a sound curried selector with positional export names, manually typed input contracts, identifier-minified shader support, a type-only `TslExportsErrorCode` union, and early rejection of global WGSL directives that Three cannot place correctly.

  Expose authored function-export metadata from the WGSL resolver and bundler loaders so integrations can address direct `export fn` declarations after mangling and minification. Add the `isShaderFunctionExport()` type guard to `@vgpu/wgsl`, with a convenience re-export from `vgpu`, for validating unknown metadata at integration boundaries.

  Treat WGSL comments as trivia around stage and resource-binding attributes so declaration DCE, emitted identifiers, and reflection metadata stay aligned.

  Use the entry source supplied by Vite and webpack during imported-graph resolution, preserving upstream transforms and virtual entries while resolving dependencies from their normal locations.

### Patch Changes

- Updated dependencies [8b2282c]
  - @vgpu/wgsl@0.4.0
  - @vgpu/core@0.4.0
  - @vgpu/adapter-mock@0.4.0
  - @vgpu/adapter-node@0.4.0
  - @vgpu/wgsl-std@0.4.0

## 0.3.1

### Patch Changes

- 0b9b564: Expose the existing documentation and verified examples workflows as two MCP tools. Add a local
  `vgpu mcp` stdio server with opt-in, output-directory-confined example downloads and publish a
  read-only Streamable HTTP endpoint at `https://vgpu.sh/api/mcp` using the stateless modern MCP
  transport.
- f4b4b27: Make online `vgpu examples` commands work on macOS and Windows. `search`, `show`, and `cat` now
  use an in-memory cache when Linux's descriptor-anchored persistent cache is unavailable. On macOS,
  `pull` uses a portable symlink-checked staging path and preserves atomic publication and recovery.
  Linux keeps its persistent offline cache and `/proc/self/fd` hardening unchanged.
- Updated dependencies [e2b4c4a]
  - @vgpu/wgsl@0.3.1
  - @vgpu/core@0.3.1
  - @vgpu/adapter-mock@0.3.1
  - @vgpu/adapter-node@0.3.1
  - @vgpu/wgsl-std@0.3.1

## 0.3.0

### Minor Changes

- 1451232: `EntryPointInfo` (`bindings`, `samplingPairs`, `inputs`) is now plain data: every field is an ordinary enumerable, own property. `JSON.stringify`, `{ ...entry }`, `Object.keys/entries/assign`, `structuredClone`, and worker `postMessage` all see the full shape — previously `bindings`, `samplingPairs` and `inputs` were non-enumerable, so they were readable through dot access but silently dropped across every serialization/structured-clone boundary (issue #252), including the `vgpu check` CLI JSON payload. The stopgap non-enumerable `toJSON()`/`EntryPointInfoJSON` this package briefly carried is removed in favor of making the underlying data itself lossless.

  Consumers that build bind group layouts (`vgpu`'s `set-layouts.ts`) still throw `VGPU-REFLECT-ENTRY-METADATA-MISSING` when an entry point arrives without `bindings`/`samplingPairs`/`inputs` metadata, rather than silently falling back to a wrong layout.

  BREAKING CHANGE (pre-1.0): code relying on `Object.keys(entryPoint)`, `{ ...entryPoint }`, or a JSON diff of an entry point _not_ containing `bindings`/`samplingPairs`/`inputs` will now see those keys. This is a clean break with no deprecated alias, consistent with this package's other 0.x breaking changes.

### Patch Changes

- Updated dependencies [b86fe6e]
  - @vgpu/wgsl@0.3.0
  - @vgpu/core@0.3.0
  - @vgpu/adapter-mock@0.3.0
  - @vgpu/adapter-node@0.3.0
  - @vgpu/wgsl-std@0.3.0
- Updated dependencies [1451232]
- Updated dependencies [6ea8edf]
- Updated dependencies [12b4efa]
- Updated dependencies [42bffb4]
- Updated dependencies [1e27582]
- Updated dependencies [836116e]
- Updated dependencies [43dfa78]
- Updated dependencies [d1b73c8]
- Updated dependencies [1255833]
- Updated dependencies [9812605]
  - @vgpu/wgsl@0.3.0
  - @vgpu/adapter-node@0.3.0
  - @vgpu/core@0.3.0
  - @vgpu/adapter-mock@0.3.0
  - @vgpu/wgsl-std@0.3.0

## 0.2.0

### Minor Changes

- 7006a36: `@vgpu/wgsl-std` is now a dependency of `vgpu`, so WGSL package imports such as `import { voronoi3d } from "@vgpu/wgsl-std/noise";` resolve in any project that ran `npm install vgpu`. Previously the WGSL resolver failed with `VGPU-WGSL-PKG-NOTFOUND: Package @vgpu/wgsl-std was not found` until the package was installed separately, which no doc mentioned. This works under npm, pnpm, and Yarn PnP: the dependency entry alone only covers hoisting layouts, so `@vgpu/wgsl` resolves the standard modules next to itself when they are not in the project's own `node_modules`. The standard modules are pure `.wgsl` text with no JavaScript entry point.

- 0026ff2: Add `DrawOptions.blendConstant` to `draw(gpu)`, closing the gap where `"constant"`/`"one-minus-constant"` blend factors were stuck at the initial `(0, 0, 0, 0)`. The constant is `[r, g, b, a]` finite numbers (values outside `[0, 1]` are allowed), emitted as `setBlendConstant` encoder state after `setPipeline` and before the draw — it is not part of the pipeline, so draws differing only in `blendConstant` share pipelines. A malformed value, or one paired with a `blend` that uses no constant factor, throws `VGPU-BLEND-CONSTANT-INVALID` at construction; constant factors without `blendConstant` stay legal and use the WebGPU pass default. Render bundles cannot set the pass blend constant, so `bundle` rejects recording such draws with `VGPU-BUNDLE-BLEND-CONSTANT`.
- ae3b42c: Add configurable depth state to `draw(gpu)` and a per-pass depth clear value. `DrawOptions.depth` takes `false` to disable depth testing or `{ write?, compare?, bias?, biasSlopeScale?, biasClamp? }`; invalid values throw `VGPU-DEPTH-INVALID` at construction. `FramePassOptions.clearDepth` sets the depth clear value in `[0, 1]` (default `1`); use `0` with `depth: { compare: "greater" }` for reversed-Z. Render passes on combined depth-stencil targets (`"depth24plus-stencil8"`, `"depth32float-stencil8"`) now emit the required `stencilLoadOp`/`stencilStoreOp` instead of producing invalid passes, and the stencil-only `"stencil8"` depth format is rejected at target creation with `VGPU-TARGET-DEPTH-STENCIL-ONLY`.

  BREAKING CHANGE (pre-1.0): the default depth compare for draws on depth targets changes from `"less"` to `"less-equal"`.

  - Before: fragments at exactly the depth already in the buffer failed the depth test, so re-drawing coplanar geometry left the first result in place.
  - After: fragments at equal depth pass and overwrite, so decals/coplanar re-draws land without a bias.
  - Who is affected: draws on targets with a depth attachment that rely on coplanar re-draws being rejected — i.e. that expect strict `"less"` semantics. Draws without a depth target, or with an explicit `compare`, are unchanged.
  - Fix to restore the old behavior: `draw(gpu, { ..., depth: { compare: "less" } })`.

- b29b180: Add entry point selection to `draw(gpu)` and `compute(gpu)` for shaders that declare several entry points. `DrawOptions.entry` is constructor-only `{ vertex?, fragment? }` names — each omitted field keeps the first entry point of that stage, exactly as before — and `ComputeOptions.entry` is one `@compute` name defaulting to the first `@compute` entry point. Selection happens before anything derived from the selected entries, so binding visibility, bind group layouts, vertex input layouts (the selected vertex entry's inputs drive geometry attribute matching), storage-stage limit checks, and the compute storage-aliasing preflight all reflect the chosen variant. Shader modules are shared per byte-identical source, so the selected entry names now join the shared pipeline cache key when they differ from the first-of-stage defaults: draws on the same source that differ only in `entry` compile distinct pipelines, while an absent option — or one explicitly naming the first-of-stage entries — keeps byte-identical descriptors and cache keys. `VGPU-ENTRY-INVALID` throws at construction for a malformed `entry` (a non-object draw value or non-string name), a name that matches no entry point in the shader, or a name whose entry point has the wrong stage; the message lists the shader's available entry points with their stages.
- f526de2: Adopt a `GPUDevice` vgpu did not create, so an ML runtime and vgpu can share one device and one queue instead of round-tripping tensors through the CPU.

  `initFromDevice(device)` — exported from `vgpu`, `vgpu/node` and `vgpu/mock` — returns the same `Gpu` as `init()`, wrapping a device owned by someone else (ONNX Runtime Web, WebLLM, transformers.js, a host engine). It is a separate entry point rather than an `init()` option on purpose: a program that lets vgpu create its own device never bundles the adoption path. Adoption is non-owning — `gpu.dispose()` drops vgpu's wrapper and leaves the native device to its owner — and because that owner can destroy or lose the device at any time, every entry point re-checks it instead of trusting the handle. The device is validated structurally (not by `instanceof`, so a device from a worker, an iframe or a test double is accepted) and a malformed one throws `VGPU-INIT-DEVICE-INVALID`; a device that is already lost is detected before `initFromDevice()` resolves, so you never get back a `Gpu` that fails on first use.

  `Device.wrapBuffer(gpuBuffer)` (`@vgpu/core`) wraps a caller-owned `GPUBuffer` as a vgpu `Buffer` without taking ownership of its native lifetime — size, usage and label are read off the buffer itself. Disposing the wrapper releases only vgpu's handle; the runtime that allocated the buffer still owns it. A value that is not a live `GPUBuffer` with finite `size`/`usage` throws `VGPU-EXTERNAL-BUFFER-INVALID`.

- 6426a94: Add `frame.cancel()`, the explicit lifecycle exit for manual frames. A `frame(gpu)` you open by hand and never submit keeps its command encoder — and, if it attached a `timer(gpu)` span or opened a `visibility(gpu)` pass, the retain that keeps those query sets alive — until `gpu.dispose()`, because a frame is never assumed abandoned: an old frame can still be submitted. `cancel()` closes it deliberately: the encoder is dropped so nothing it encoded ever runs, and every telemetry instance the frame attached releases that frame's retain without encoding a resolve or starting a readback, so no phantom duration or phantom `"hidden"` can land and a disposed timer/visibility is destroyed right away. Cancelling is idempotent like submitting — a second `cancel()` does nothing and `submit()` after `cancel()` is a no-op, so calling `cancel()` inside a `frame(gpu, cb)` callback after its passes close is safe — while `cancel()` from an active pass callback throws the new `VGPU-FRAME-PASS-ACTIVE` (the pass descriptor still references its resources), `cancel()` after `submit()` throws `VGPU-FRAME-SUBMITTED` (queued work cannot be taken back), and `pass()` or a retained `FramePass` operation after `cancel()` throws `VGPU-FRAME-CANCELED` (it would encode into a dropped encoder).
- 1905a0c: **BREAKING: the `Gpu` facade is gone. Every factory is a free function whose first argument is the gpu.**

  0.2.0 is a clean break: there are no deprecated aliases and no compatibility layer. `init()` still returns a `Gpu`, but that object is now only a device handle and a lifetime — `device`, `gpu`, `disposed`, `onError()`, `settled()`, `dispose()`. Everything that used to hang off it is a named export of `vgpu`, `vgpu/node` and `vgpu/mock`.

  Why: the facade forced every entrypoint to import every feature, so a program that only drew a triangle still paid for compute, timers, occlusion queries, ping-pong and the scene primitives. Free functions are tree-shakable — you pay for the imports you write. The objects the factories return keep their methods (`frame.pass`, `draw.set`, `geometry.slice`, `timer.span`, `effect.draw`), so only the creation call changes.

  | 0.1.x                                           | 0.2.0                                                   |
  | ----------------------------------------------- | ------------------------------------------------------- |
  | `gpu.surface(canvas, opts?)`                    | `surface(gpu, canvas, opts?)`                           |
  | `gpu.target(opts)`                              | `target(gpu, opts)`                                     |
  | `gpu.effect(source, opts?)`                     | `effect(gpu, source, opts?)`                            |
  | `gpu.draw(opts)`                                | `draw(gpu, opts)`                                       |
  | `gpu.geometry(descriptor \| recipe)`            | `geometry(gpu, descriptor \| recipe)`                   |
  | `gpu.frame(cb?)`                                | `frame(gpu, cb?)`                                       |
  | `gpu.frame.loop(cb, opts?)`                     | `frameLoop(gpu, cb, opts?)`                             |
  | `gpu.bundle(opts, record)`                      | `bundle(gpu, opts, record)`                             |
  | `gpu.compute(source, opts?)`                    | `compute(gpu, source, opts?)`                           |
  | `gpu.storage(bytes, access?)`                   | `storage(gpu, bytes, access?)`                          |
  | `gpu.pingPong(w, h, opts?)`                     | `pingPong(gpu, w, h, opts?)`                            |
  | `gpu.pingPongStorage(bytes)`                    | `pingPongStorage(gpu, bytes)`                           |
  | `gpu.uniforms(values)`                          | `uniforms(gpu, values)`                                 |
  | `gpu.sampler(desc?)`                            | `sampler(gpu, desc?)`                                   |
  | `gpu.timer()`                                   | `timer(gpu)`                                            |
  | `gpu.visibility(opts?)`                         | `visibility(gpu, opts?)`                                |
  | `gpu.time` / `gpu.deltaTime` / `gpu.frameCount` | `clock(gpu).time` / `.deltaTime` / `.frameCount`        |
  | `gpu.clearColor` (global default)               | `target.clearColor` / `surface.clearColor` (per target) |

  ```ts
  // 0.1.x
  const gpu = await init();
  const view = gpu.surface(canvas, { dpr: [1, 2] });
  const wave = gpu.effect(WAVE_WGSL, { set: { speed: 2 } });
  gpu.clearColor = [0.02, 0.02, 0.04, 1];
  gpu.frame.loop(() => {
    wave.set({ time: gpu.time });
    gpu.frame((f) => f.pass(view, wave));
  });

  // 0.2.0
  import { clock, effect, frameLoop, init, surface } from "vgpu";

  const gpu = await init();
  const view = surface(gpu, canvas, {
    dpr: [1, 2],
    clearColor: [0.02, 0.02, 0.04, 1],
  });
  const wave = effect(gpu, WAVE_WGSL, { set: { speed: 2 } });
  const time = clock(gpu);
  frameLoop(gpu, (frame) => {
    wave.set({ time: time.time });
    frame.pass(view, wave);
  });
  ```

  ### The clock is a free function too: `clock(gpu)`

  `clock(gpu)` returns `{ time, deltaTime, frameCount, advance(dtSeconds) }` — one instance per gpu, created lazily. Reading it is the direct replacement for the old `gpu.time` / `gpu.deltaTime` / `gpu.frameCount` fields, which no longer exist.

  `advance(dtSeconds)` is new and is the reason the clock is worth an object: it moves the clock forward immediately and claims that frame's tick, so a later `frame(gpu)` counts the frame but does not advance time a second time. One tick per frame, manual first. That is what makes an external ticker (GSAP, Motion, an XR frame callback), a timescale, a fixed timestep or a deterministic replay possible without a second clock fighting vgpu's:

  ```ts
  import { clock, frame } from "vgpu";

  const time = clock(gpu);
  gsap.ticker.add((_total, deltaMs) => {
    time.advance(deltaMs / 1000); // your delta, your timeline
    frame(gpu, (f) => f.pass(view, wave)); // renders; does not re-advance
  });
  ```

  Without `advance()`, `frame()` and `frameLoop()` keep advancing the clock with wall-clock deltas exactly like 0.1.x. `frameCount` counts frames, never advances. Invalid deltas (negative, `NaN`, `Infinity`) throw `VGPU-CLOCK-DELTA-INVALID`. The full technique is documented in the guide _Driving vgpu with an external ticker — GSAP/Motion/XR_.

  ### Clear color belongs to the target

  The global `gpu.clearColor` is gone. Each target carries its own default, at creation or at runtime:

  ```ts
  const scene = target(gpu, {
    size: [1280, 720],
    clearColor: [0.02, 0.02, 0.04, 1],
  });
  const view = surface(gpu, canvas, { clearColor: [0, 0, 0, 1] });

  scene.clearColor = [0.1, 0, 0.1, 1]; // mutable, validated on assignment
  ```

  Precedence in a pass: the pass `clear` color wins, then `target.clearColor`, then the built-in `[0, 0, 0, 1]`. `clear: false` is unchanged — it still preserves color/depth, and it is still rejected on MSAA targets (`VGPU-PASS-PRESERVE-MSAA`). Invalid values still throw `VGPU-CLEAR-COLOR-INVALID`, now pointing at `target.clearColor` / `surface.clearColor`.

  ### Geometry is one symbol

  `geometry(gpu, input)` accepts both a raw descriptor and a scene recipe (`box()`, `plane()`, …), and each recipe carries its own builder — importing `box` retains only the box builder, not the primitive table. There is no `geometryFromRecipe`, and `vgpu/scene` deliberately does not re-export the `geometry` factory (it would pull the device path into the scene budget); import it from `vgpu`.

  ### Diagnostics

  Error **codes are unchanged**. Every user-facing message and fix-it now spells the API the way you call it — `compute(gpu, source)`, `bundle(gpu, { target }, cb)`, `storage(gpu, bytes, { indirect: true })`, `sampler(gpu)` — so a copy-pasted fix compiles. Two cross-cutting codes are now documented on `Gpu`:

  - `VGPU-GPU-DISPOSED` — a factory (or `clock`) ran after `gpu.dispose()`.
  - `VGPU-GPU-FOREIGN` — the first argument was not created by `init()`.

  ### Migration checklist

  1. Import what you create: `import { clock, draw, effect, frame, frameLoop, geometry, sampler, surface, target } from "vgpu";` (or `vgpu/node`, `vgpu/mock`).
  2. Rewrite `gpu.x(...)` as `x(gpu, ...)` per the table. Methods on returned objects do not change.
  3. Replace `gpu.frame.loop(cb)` with `frameLoop(gpu, cb)` and `gpu.frame(cb)` with `frame(gpu, cb)`.
  4. Replace `gpu.time` / `gpu.deltaTime` / `gpu.frameCount` with a `const time = clock(gpu)` hoisted out of the loop.
  5. Move `gpu.clearColor` to the target(s) that clear: an option at creation, or an assignment at runtime.
  6. Type-only imports (`Gpu`, `Surface`, `Target`, `Draw`, `Effect`, `Frame`, …) are unchanged.

- d57a030: **BREAKING:** the low-level GPU vertex/index resource is now called `Geometry`, freeing the name `Mesh` for the renderable scene-tree node (`mesh(geometry, material)` in `vgpu/scene`, the three.js acception). This is a clean break at 0.2.0 — the old names are removed, there are no deprecated aliases.

  | Old (0.1.x)                                             | New (0.2.0)                                                         |
  | ------------------------------------------------------- | ------------------------------------------------------------------- |
  | `gpu.mesh(geometry)` / `gpu.mesh(options)`              | `geometry(gpu, descriptor)` / `geometry(gpu, options)`              |
  | `DrawOptions.mesh`                                      | `DrawOptions.geometry`                                              |
  | `Mesh`                                                  | `Geometry`                                                          |
  | `MeshOptions`                                           | `GeometryOptions`                                                   |
  | `MeshLike`                                              | `GeometryLike`                                                      |
  | `MeshBuffer` / `MeshBufferOptions`                      | `GeometryBuffer` / `GeometryBufferOptions`                          |
  | `MeshSlice` / `MeshSliceOptions`                        | `GeometrySlice` / `GeometrySliceOptions`                            |
  | `MeshAttributes` / `MeshAttributeOverride` / `MeshData` | `GeometryAttributes` / `GeometryAttributeOverride` / `GeometryData` |
  | `slice.mesh` (parent back-reference)                    | `slice.geometry`                                                    |
  | `SceneMesh` (`vgpu/scene`)                              | `Geometry` (re-exported as a type from `vgpu/scene`)                |

  Migration — the 0.1.x `Mesh` names become `Geometry` names, and the factory is the free function of 0.2.0 (see the free-functions changeset):

  ```ts
  import { draw, geometry } from "vgpu";
  import type { Geometry, GeometryLike, GeometrySlice } from "vgpu";

  const cube: Geometry = geometry(gpu, box({ size: 1 }));
  const half: GeometrySlice = cube.slice({ vertexCount: 18 });
  const cubeDraw = draw(gpu, { shader, geometry: cube });
  ```

  `SceneGeometry` (the pure, device-agnostic descriptor produced by `box()`, `sphere()`, …) keeps its name, and the scene-tree `mesh()` / `MeshNode` exports of `vgpu/scene` are unchanged. Error codes stay `VGPU-MESH-*` (they are scope-bound identifiers), but their `where`/message text now teaches the new names — e.g. `geometry`, `geometry.slice`, `GeometryLike.vertexCount`.

  Also in 0.2.0, scene cameras and controls validate their inputs instead of silently producing broken matrices — these are observable behavior changes for call sites that were passing degenerate values:

  - `perspectiveCamera()` validates `aspect` (must be positive and finite) in the constructor and in `set()`. Call sites that passed `canvas.width / canvas.height` without clamping (zero-sized canvas → `0` or `Infinity`) now throw `VGPU-SCENE-VALUE-INVALID` instead of producing `Infinity`-filled projection matrices.
  - `orthographicCamera()` rejects empty or non-finite extents (`left === right`, `top === bottom`, `NaN`, …). Inverted ranges are still legal — they remain the supported way to Y-flip.
  - Orbit controls and lights reject non-finite values (`NaN`/`Infinity`) instead of poisoning transforms and light blocks.

- ccbdd95: Add `timer(gpu)` for GPU pass timing. `timer.span(name)` passed as `FramePassOptions.timer` writes a begin/end timestamp pair around the pass via the pass descriptor's `timestampWrites`; each frame appends a single `resolveQuerySet` of the contiguous used range to the frame encoder before submit, and results are read back through rotated staging buffers without ever blocking a frame. Decoded durations arrive in milliseconds through `timer.onResults(cb)`, keyed by span name, typically 1–2 frames after submit; timestamps are implementation-defined ns ticks and negative deltas (counter resets) are clamped to 0. Requires the `"timestamp-query"` device feature — `timer(gpu)` throws `VGPU-TIMER-INVALID` at creation without it, pointing at `init({ requiredFeatures: ["timestamp-query"] })`. The same code covers duplicate span names within one frame, spans used across gpus, malformed `timer` options, and disposed timers; capacity starts at 32 spans and grows only at frame boundaries up to WebGPU's 4096-query set limit (2048 spans per frame, beyond which `VGPU-TIMER-CAPACITY` throws). Failed asynchronous query readbacks are dropped without rejecting the frame and reported through `gpu.onError` as `VGPU-QUERY-READBACK`. The mock GPU device now supports the full path — `createQuerySet` (instrumented), `timestampWrites` on pass descriptors, `resolveQuerySet` writing deterministic fake u64 values, and real `copyBufferToBuffer` between mock buffers — so timing is testable end-to-end with `createMockAdapter({ features: ["timestamp-query"] })`.
- 8c186ae: Add `visibility(gpu)` for occlusion queries — core WebGPU, no device feature required. A pass opened with the new `FramePassOptions.visibility` carries the instance's occlusion query set, and the new `FramePass.occlusion(query, body)` wraps a proxy draw (a `Draw`, an `Effect`, or a callback encoding several draws) in `beginOcclusionQuery`/`endOcclusionQuery` on a per-frame contiguous slot; one `resolveQuerySet` of the used range is appended to the frame encoder before submit and read back without ever blocking a frame. Results are zero vs non-zero only, per the WebGPU occlusion semantics, and latch asynchronously into stable `vis.query(label)` handles: `q.hidden` is `true` only when a completed query confirmed zero passing samples (unknown/visible read as `false` — the safe default is to draw), `q.state` reports `"visible" | "hidden" | "unknown"`, and `q.age` counts frames since the last applied result. `reset()` (per handle or whole instance) flips state to `"unknown"` immediately and discards in-flight pre-reset readbacks, for camera cuts; `dispose()` frees a handle's label for reuse safely. Capacity is a declared contract (`{ capacity }`, default 64, max 4096 — `VGPU-VIS-CAPACITY-LIMIT`); overflowing it throws `VGPU-VIS-CAPACITY` at the offending `occlusion()` call. Validation also covers `VGPU-VIS-LABEL-DUPLICATE`, `VGPU-VIS-DISPOSED`, `VGPU-VIS-NO-DEPTH` (occlusion culling needs a depth attachment), `VGPU-QUERY-NO-VISIBILITY`, `VGPU-QUERY-NESTED`, `VGPU-QUERY-DUPLICATE` (same handle twice in one frame, across passes too), and `VGPU-VIS-INVALID` for mismatched instances or gpus. Draws replayed from bundles inside an occlusion scope count toward the active query. Failed asynchronous query readbacks are dropped without rejecting the frame and reported through `gpu.onError` as `VGPU-QUERY-READBACK`. The mock GPU render pass encoder now records `beginOcclusionQuery`/`endOcclusionQuery` scopes (instrumented no-ops), so the whole path is testable end-to-end.
- d030381: Add GPU-driven indirect draws and compute dispatches. `storage(gpu, bytes, { indirect: true })` — the second argument now also accepts a `StorageOptions` bag `{ access?, indirect? }` — appends the `"indirect"` buffer usage. `DrawCallOptions.indirect` (a `StorageBuffer` or `{ buffer, offset? }`, offset defaulting to `0`) encodes `drawIndirect` for non-indexed draws (4 u32 arguments, 16 bytes) or `drawIndexedIndirect` for indexed geometries (5 32-bit arguments, 20 bytes; the index buffer is still set), in one-shot `draw.draw()`, `FramePass.draw`, and `bundle` recording alike. `Compute.dispatch({ indirect })` encodes `dispatchWorkgroupsIndirect` (3 u32 counts, 12 bytes); positional `dispatch(x, y?, z?)` is unchanged. `VGPU-INDIRECT-INVALID` throws at call time for a malformed value, a buffer created without the indirect flag, an offset that is not a non-negative multiple of 4, arguments that do not fit the buffer, or `indirect` combined with CPU-side counts in the same call. Per the WebGPU spec, a non-zero buffered `firstInstance` needs the `"indirect-first-instance"` feature or the indirect draw is treated as a no-op — GPU-side data that cannot be validated on the CPU.
- ea7cd96: Add `DrawOptions.multisample` to `draw(gpu)`: constructor-only `{ alphaToCoverage?, mask? }` multisample state. `alphaToCoverage` maps to `GPUMultisampleState.alphaToCoverageEnabled` (fragment alpha becomes a coverage mask) and `mask` to the sample bitmask; the pipeline's sample `count` still comes from the target's `sampleCount`. Unset fields stay omitted from the descriptor and draws without the option keep byte-identical pipeline cache keys and behavior; draws that differ only in multisample state compile distinct pipelines. A non-object `multisample`, non-boolean `alphaToCoverage`, or a `mask` outside integer `[0, 0xFFFFFFFF]` throws `VGPU-MULTISAMPLE-INVALID` at construction (mask bits above the target's sample count are legal and ignored, mirroring WebGPU), and compiling `alphaToCoverage: true` against a non-MSAA target signature throws `VGPU-MULTISAMPLE-INVALID` telling you to create the target with `msaa: true` — at construction when `targets: [...]` is given.
- 47f7ec8: Add `constants` to `DrawOptions` (`draw(gpu)`) and `ComputeOptions` (`compute(gpu)`): constructor-only values for WGSL `override` pipeline constants, flowing into `GPUProgrammableStage.constants` — both the vertex and fragment stages for draws (WebGPU matches keys against the module's override declarations, not per entry point, so one record serves both stages) and the compute stage for compute pipelines. Key by override name, or by the decimal string of `N` when the declaration has `@id(N)` (the name is not usable then, mirroring WebGPU's identifier rule). Values are finite numbers or booleans; booleans convert to `1`/`0` doubles that WebGPU converts to the override's WGSL type (bool/i32/u32/f32/f16). Draws that differ only in `constants` compile distinct pipelines; an absent option — or an empty `{}` — keeps byte-identical descriptors and pipeline cache keys. `VGPU-CONSTANTS-INVALID` throws at construction for a non-object `constants`, a key that matches no override in the shader (the message lists the available overrides), a value that is neither a finite number nor a boolean, or an override declared without a default that `constants` does not provide.

  `@vgpu/wgsl` reflection: `OverrideInfo` gains an optional `id` field carrying the `@id(N)` pipeline constant ID; `defaultValue` continues to mark declarations with a default initializer. The change is additive — existing `Reflection` consumers are unaffected.

- 580b6d5: Add `FramePassOptions.depthReadOnly` to `Frame.pass`. When true, the pass's depth-stencil attachment is built with `depthReadOnly: true` and omits `depthLoadOp`/`depthStoreOp` — WebGPU requires the ops to be absent for read-only aspects — and combined depth-stencil formats also set `stencilReadOnly: true` and omit the stencil ops. Depth can be tested against and sampled in the same pass but not written: offscreen depth textures now carry `texture_binding` usage, so the pass target's own `target.depth` can be bound with `set()` inside its read-only pass (depth-aware particles, SSAO, soft depth). Draws are pre-validated against the pass, mirroring WebGPU `setPipeline`'s `[[writesDepth]]`/`[[writesStencil]]` rules: a depth-writing draw (the default is `write: true` — use `depth: { write: false }` or `depth: false`) or a stencil-writing draw (any unculled face op other than `"keep"` with a nonzero stencil `writeMask`) throws `VGPU-PASS-DEPTH-READONLY` at encode. The same code is thrown for the dead options and contradictions — a non-boolean value, `depthReadOnly: true` on a target without depth, or combining it with `clearDepth`/`clearStencil` (a color `clear` remains fine: only depth/stencil ops are omitted) — and for `FramePass.bundles` in a read-only pass, since `bundle` always records bundles with writable depth/stencil and WebGPU only executes read-only-recorded bundles there. MSAA targets are rejected separately with `VGPU-PASS-DEPTH-READONLY-MSAA`, because their discarded multisampled depth cannot be read reliably by a later read-only pass.
- e37f89d: Add per-pass `viewport` and `scissor` options to `FramePassOptions`. Both are emitted once right after the pass opens and apply to every draw in the pass, including replayed bundles. `viewport` is `{ x?, y?, width, height, minDepth?, maxDepth? }` (defaults `x`/`y` `0`, `minDepth` `0`, `maxDepth` `1`) following WebGPU `setViewport` rules — float pixels bounded by device limits, `minDepth <= maxDepth` — and throws `VGPU-PASS-VIEWPORT-INVALID` at pass open otherwise. `scissor` is `[x, y, width, height]` non-negative integers validated at pass open against the target's current pixel size (targets are resizable), throwing `VGPU-PASS-SCISSOR-INVALID` with the current size in the message when out of bounds. The scissor clips draws only; a clearing pass still clears the full attachment.
- 213e467: Add `DrawOptions.colors` to `draw(gpu)`: per-color-target blend/writeMask overrides for MRT draws, aligned by index with the target's color attachments. `null`/missing entries — and omitted fields of an entry — inherit the top-level `blend`/`writeMask`, so `colors: [null, { writeMask: [] }]` silences the second G-buffer attachment while the first keeps the uniform state. Draws that differ only in `colors` compile distinct pipelines; draws without `colors` keep today's pipeline keys and behavior. A non-array `colors` or an entry that is neither `null` nor `{ blend?, writeMask? }` throws `VGPU-COLORS-INVALID` at construction (entry values reuse the `VGPU-BLEND-INVALID`/`VGPU-WRITEMASK-INVALID` rules), and compiling against a target signature whose color attachment count differs from `colors.length` throws `VGPU-COLORS-INVALID` with both counts in the message.
- bf7c688: Add `DrawOptions.stencil` to `draw(gpu)` and `FramePassOptions.clearStencil` to `Frame.pass`. `stencil` is constructor-only `{ front?, back?, readMask?, writeMask?, ref? }` state for targets whose depth format has a stencil aspect: `front`/`back` map to `GPUDepthStencilState.stencilFront`/`stencilBack` (`compare`/`fail`/`depthFail`/`pass` → `compare`/`failOp`/`depthFailOp`/`passOp`, defaults `"always"`/`"keep"`), omitted `back` mirrors the normalized `front`, and `readMask`/`writeMask` (u32, default `0xFFFFFFFF`) map to `stencilReadMask`/`stencilWriteMask`, merging into the same depth-stencil state as the `depth` option. Unset fields stay omitted, so draws without the option keep byte-identical descriptors and pipeline cache keys; draws that differ only in stencil pipeline state compile distinct pipelines. `ref` is encoder state emitted as `setStencilReference` before the draw (only when provided, including an explicit `0`) and stays out of the pipeline key, so draws differing only in `ref` share pipelines; render bundles reject recording draws whose stencil has `ref` with `VGPU-BUNDLE-STENCIL-REF` (bundle encoders cannot set the pass stencil reference), while stencil without `ref` records fine. Malformed stencil options throw `VGPU-STENCIL-INVALID` at construction, and any stencil state against a signature whose depth format lacks a stencil aspect throws `VGPU-STENCIL-INVALID` at compile/draw time suggesting `depth: "depth24plus-stencil8"`. `clearStencil` (integer in `[0, 0xFFFFFFFF]`, default `0`, masked by WebGPU to the stencil aspect's bit width) threads into the pass depth-stencil attachment's `stencilClearValue`; invalid values or a target without a stencil aspect throw `VGPU-PASS-CLEARSTENCIL-INVALID`, and combining it with `clear: false` throws `VGPU-PASS-PRESERVE-CLEARSTENCIL`.
- 12aa696: Support float texture formats in texture/target readback, closing the gap where `target.read()` on an HDR target threw `VGPU-CORE-UNSUPPORTED-FORMAT`.

  `Texture.read()`, `Target.read()`, and `Surface.read()` now copy back `rgba16float`, `rgba32float`, `r16float`, `rg16float`, `r32float`, `rg32float`, `r8unorm`, and `rg8unorm` in addition to the existing `rgba8unorm` / `rgba8unorm-srgb` / `bgra8unorm` / `bgra8unorm-srgb`. `read()` keeps its `Promise<Uint8Array>` signature and returns the raw unpadded texel bytes of the texture's own format (`width * height * bytesPerPixel`), so `rgba8unorm` readback is byte-for-byte unchanged.

  New `Texture.readFloats()` / `Target.readFloats()` / `Surface.readFloats()` return a `Float32Array` with one f32 per component (row-major, `width * height * components` long): binary16 texels are widened to f32 (subnormals, infinities, and NaN included), f32 texels are copied verbatim, and `unorm8` texels are normalized to `[0, 1]` without srgb gamma conversion — so HDR values above `1` and negatives survive the readback instead of being clamped into bytes.

  Formats outside that table (depth/stencil, packed such as `rgb10a2unorm` / `rg11b10ufloat`, snorm/uint/sint, and compressed) still throw `VGPU-CORE-UNSUPPORTED-FORMAT`, now listing the supported formats in the message.

  The mock device also gained a real `queue.writeTexture` and allocates its texel storage from the texture's format and layer count, so `writeTexture` + `read()` / `readFloats()` round-trips per format on the mock adapter with the same byte layout a real device produces: `bytesPerRow` / `rowsPerImage` padding, `origin` (including array layers) and the `bgra*` → RGBA swizzle all behave as they do on a real readback, `read()` returns layer 0 like `copyTextureToBuffer` does, and unsupported formats are rejected on the mock exactly as they are on a real device. The mock stores mip 0 only, so `writeTexture` with `mipLevel > 0` now throws instead of silently corrupting mip 0.

  Note for custom `Target` implementers (pre-1.0): the `Target` interface gained a required `readFloats(): Promise<Float32Array>` member. Delegating to `this.color.readFloats()` — what `target(gpu)` and `surface(gpu)` do — is enough.

- 3da184f: Add `DrawOptions.unclippedDepth` to `draw(gpu)` and adapter feature checks for `init({ requiredFeatures })`. `unclippedDepth: true` maps to `GPUPrimitiveState.unclippedDepth`, disabling depth clipping so geometry outside `[near, far]` is not clipped; it requires the `"depth-clip-control"` device feature, checked against `device.features` at construction. A non-boolean value, or `true` on a device without the feature, throws `VGPU-UNCLIPPED-DEPTH-INVALID` with the exact `init({ requiredFeatures: ["depth-clip-control"] })` guidance. The option is emitted only when `true` and joins the pipeline cache key only when set, so draws without it — or with an explicit `false` — keep byte-identical descriptors and cache keys, while draws differing only in `unclippedDepth` compile distinct pipelines.

  `init({ requiredFeatures })` now validates requested features against the adapter's supported set before `requestDevice` in the browser, node, and mock adapters, failing with `VGPU-FEATURE-UNSUPPORTED` instead of a cryptic native rejection (`validateRequiredFeatures`/`unsupportedFeaturesError` are exported from `@vgpu/core`). `createMockAdapter({ features })` declares the features the mock adapter supports and `createMockGPUDevice({ features })` creates a device whose `features` set reflects them — faithful to WebGPU, a mock device enables exactly the requested features, so tests can exercise feature-gated paths with and without the grant.

### Patch Changes

- c21def5: the bare vgpu command now routes agents and humans to the docs workflow
- 5261169: Prevent shared uniform updates from modifying object prototypes through unsafe property names.
- ef1213b: the docs/examples CLI now points to https://vgpu.sh
- Updated dependencies [8345a03]
- Updated dependencies [65cc995]
- Updated dependencies [2856407]
- Updated dependencies [3731a3c]
- Updated dependencies [eba8e4d]

  - @vgpu/wgsl-std@0.2.0
  - @vgpu/wgsl@0.2.0
  - @vgpu/core@0.2.0
  - @vgpu/adapter-mock@0.2.0
  - @vgpu/adapter-node@0.1.7

- 69b3f16: Fix render-pipeline cache collisions for strip-topology geometries that derive `stripIndexFormat` from `indexFormat`. The derived format now participates in the cache key exactly as it does in the WebGPU pipeline descriptor, so `uint16` and `uint32` strip meshes cannot incorrectly share a pipeline.
- 4178c6e: Stop the render loops a gpu created when it is disposed: `frameLoop(gpu, cb)` handles are tracked like the timers and visibilities `gpu.dispose()` already releases, so disposal cancels the scheduled tick and the callback stops running against a disposed device (a loop that was stopped by hand drops its registration first). Internal tidy-ups with no behavior change: telemetry instances now expose an explicit `frameAbandoned(frame)` hook for frames that never reach the queue — a failed pass, a failed finish/submit, a cancelled frame — instead of the implicit `finalizeFrame(ABANDONED_FRAME)` + `frameSubmitted` pairing, and the `VGPU-QUERY-READBACK` error moved from an inline construction in the query ring to a `queryReadbackError()` factory in `errors.ts` like every other vgpu error.
- Updated dependencies [0026ff2]
- Updated dependencies [f526de2]
- Updated dependencies [ccbdd95]
- Updated dependencies [8c186ae]
- Updated dependencies [d030381]
- Updated dependencies [388477e]
- Updated dependencies [47f7ec8]
- Updated dependencies [e37f89d]
- Updated dependencies [bf7c688]
- Updated dependencies [12aa696]
- Updated dependencies [3da184f]
- Updated dependencies [f526de2]
- Updated dependencies [8fc4daf]
  - @vgpu/core@0.2.0
  - @vgpu/wgsl@0.2.0
  - @vgpu/adapter-mock@0.2.0
  - @vgpu/adapter-node@0.1.7
