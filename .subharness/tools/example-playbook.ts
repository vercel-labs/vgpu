// How to build an apps/docs gallery example, written down so the example agents do not have to
// rediscover the contract, the registration points, or the verification loop on every run.
// The lead revises this file after every example from the builder's retrospective.
//
// Two blocks. exampleContract is what a finished example must satisfy and how to look at it running:
// both the example-builder and the example-reviewer receive it. exampleBuilderNotes is how to get
// there (the builder's other tools, facts about the Motion library, thumbnails, builds and budgets):
// only the example-builder receives it.

export const exampleContract = `
# Building a vgpu docs gallery example

Paths below are relative to apps/docs unless they start at the repo root.

## Deliverable: registry/examples/<slug>/
- index.tsx — \`'use client'\`; \`export function Example()\` plus the literal line
  \`export default Example;\` (a test greps for it). Canonical body: a \`relative h-full w-full
  overflow-hidden bg-black\` root div, a \`block h-full w-full touch-none\` canvas, and a useEffect that
  calls \`const renderer = createRenderer({ canvas, container })\`, does \`void renderer.ready\` (the
  rejection stays unhandled on purpose so the preview host shows its "Preview error" overlay), and
  returns \`() => renderer.dispose()\`. No example-specific error reporting. Keep it a thin
  mount/cleanup wrapper. When the subject is DOM content (Motion-animated elements) that content may
  live in sibling .tsx files, and React and the renderer may share a DOM-free store created in
  index.tsx with \`useState(createStore)\` and passed as \`createRenderer({ canvas, container, store })\`.
  Put \`aria-hidden="true"\` on the canvas when the DOM carries the content.
- renderer.ts — \`createRenderer({ canvas, container?, ... })\` returns \`{ ready, dispose }\` synchronously:
  - \`ready = initialize().catch(...)\`; after every await check a \`disposed\` flag and dispose a GPU
    that arrives late; on failure dispose and rethrow.
  - \`surface(gpu, canvas, { dpr: [1, 2] })\`; the surface auto-resizes; subscribe with
    \`output.onResize(cb)\` (called immediately, then on change; never call frame() inside it).
  - \`dispose\` is idempotent: remove listeners/observers, destroy lil-gui, cancel Motion frame
    callbacks/animations, then \`gpu.dispose()\` (it releases every vgpu child — do not dispose them
    one by one).
  - renderer.ts must not contain the identifier \`renderThumbnail\` (a test checks).
  - Reduced motion: \`window.matchMedia('(prefers-reduced-motion: reduce)')\` (listen for \`change\`
    too) and/or Motion's useReducedMotion; provide a calmer path, not a frozen page.
- GPU code shared by the live renderer and the thumbnail goes in its own module (e.g. pipeline.ts /
  simulation.ts) that imports nothing DOM-bound: everything reachable from render-thumbnail.ts is
  bundled by esbuild and executed in Node.
- Shaders: .wgsl files imported as \`import source from './name.wgsl'\`. Filenames kebab-case.
  Published files may import packages (vgpu, motion, lil-gui, react) and files inside the example
  directory only — never app helpers or another example; no node: imports outside the thumbnail.
- No extra HTML chrome: the example is its canvas, lil-gui, and only the DOM elements that are the
  demo's subject (e.g. Motion-animated cards, a draggable orb). No titles, eyebrows, taglines, hint
  or instruction text, legends or badges over the canvas — the page around the example already has
  the title and description. Instructions go in aria-labels / sr-only text.
- meta.ts — \`export const meta = { kind: 'example', apiOrder, slug, title, description, tags, capabilities, files, thumb? } as const;\`
  with plain literals (ingest reads the AST; no concatenation). \`apiOrder\` is the zero-based download
  index. Append new downloadable examples at the next index; never renumber existing examples.
  Other registry scenes omit \`apiOrder\` and group files by role instead of using an ordered array.
  For downloadable examples, \`description\` is ONE
  sentence of at most ~25 words saying what the viewer sees and which libraries do what (it renders
  as the lede under the title on the example page); implementation detail belongs in the code. \`files\` = published
  sources in reading order, index.tsx first, must include renderer.ts, must NOT include
  render-thumbnail.ts or tests. tags/capabilities come from
  lib/examples-api/vocabulary/{tags,capabilities}.json; add missing terms (kebab-case, keep the
  files sorted). Gallery cards show the first 3 tags. \`thumb\`: warmupFrames, time, dt,
  requiredLimits.
- render-thumbnail.ts — \`export async function renderThumbnail(gpu: Gpu, target: Target, options: Options = {}): Promise<void>\`
  (a function declaration, not an arrow const). The script passes \`{ warmupFrames, dt, time,
  publicAssetsRoot }\` (warmupFrames defaults to 60, 3 in proof mode; dt 1/60) and a fresh headless
  Gpu with an \`rgba8unorm\` Target (no depth) at 1280×720 (card) and 1600×900 (hero). Advance time
  explicitly per frame, render deterministic synthetic inputs through the real pipeline, and in
  \`finally\` await \`Promise.allSettled([Promise.resolve().then(() => gpu.gpu.queue.onSubmittedWorkDone()),
  Promise.resolve().then(() => gpu.settled())])\`; never dispose the Gpu there. Luma variance must be
  ≥ 6. It may import node: modules and pngjs.
- Tests (*.test.ts only, node environment — no jsdom, so keep React thin and test stores and pure
  modules; stub window/rAF/ResizeObserver/document with vi.stubGlobal): renderer.test.ts using the
  house pattern that routes vgpu free functions to per-test GPU doubles (copy
  registry/examples/gradient/renderer.test.ts; registry/examples/spiral-galaxy/renderer.test.ts
  shows a lil-gui fake and a frame() mock that runs its callback). Cover: late init after dispose, init failure rejects ready
  and disposes, dispose idempotent and releases listeners/GUI/Motion callbacks, thumbnail waits for
  both drains. lib/example-foundation.test.ts imports every index.tsx graph in Node, so module top
  levels must not touch window/document. Run tests from the repo root
  (\`pnpm exec vitest run apps/docs/registry/examples/<slug>\`); apps/docs has no vitest config of its own. In
  vitest a .wgsl import is \`{ wgsl, functionExports, version }\` and module-level names are mangled
  (\`_vgsl_<hash>__NAME\`) — a test that checks WGSL constants against TypeScript must match that
  prefix. Keep constants shared by TS and WGSL in one place (a uniform, or a test that pins them).
  When mocking \`motion\`, spread \`await importOriginal()\` so pure generators (\`inertia\`, \`spring\`)
  stay real for tests and the thumbnail.

## Registration
1. Run \`pnpm registry:index\` from the repo root to regenerate registration from meta.ts. Do not
   edit the slug, loader, or metadata lists by hand.
2. lib/example-foundation.test.ts — bump \`expect(exampleSlugs).toHaveLength(N)\`.
3. scripts/example-chunk-budgets.json — \`examples.<slug>\` gzip bytes plus a \`$comment:<slug>\` (how
   it was measured, what dominates). Put it in the same commit as the example: the checker requires
   exact slug coverage, so a commit without it fails CI.
4. public/examples/<slug>.card.png + .hero.png (rendered by the builder; its notes have a Thumbnails section).
5. \`node scripts/ingest-examples.mjs\` regenerates lib/examples-source.generated.ts and
   lib/example-thumbs.generated.ts (the thumbs entry appears only once both PNGs exist). Re-run after
   any change to published files or PNGs; commit both outputs.

## Tools
- capture_preview — /preview/<slug> in headless Chrome with a real WebGPU adapter (Apple Metal
  here). Screenshots and burst contact sheets come back as images, with console problems, the
  preview error overlay, Next dev errors, pixel stats (\`uniform: true\` = black or failed frame), the
  focused element per shot, eval/rects/gui results, and perf.
  - Viewports that matter: fullscreen 1280×720, the gallery detail page's 16:9 iframe 832×468 (most
    visitors see this), a phone 390×844 with \`touch: true\` and \`pointer: "touch"\` steps.
  - Performance: match the target viewport/DPR and keep them fixed. A \`perf\` step reports
    \`frameMs\` (display-paced intervals), callback CPU time and \`queueCompletionP95MedianMs\`
    (queue completion latency, including queueing and callback scheduling). None measures GPU
    execution or utilization. Read .claude/skills/vgpu-agent-flow/references/performance-measurement.md
    for scoped CPU/GPU measurements and controlled comparisons. Screenshots default to CSS size; \`scale: 1\` on a clip gives
    device pixels.
  - Animation: a \`burst\` (e.g. 12 frames every 50 ms) shows a gesture or transition in one image;
    \`gui\` sets lil-gui controllers by label (option controllers by option label) to compare variants
    without editing code; \`rects\` and element anchors (\`{ selector, at }\`) target things that move;
    \`key\` Enter/Space activate buttons.
  - Element anchors on down/click/drag jump straight to the element, so pressing a moving target
    (a coasting orb) lands on it. Failures come back as text ("capture_preview failed: No element
    matches ..."). Images are downscaled to fit the result (~2.5 MB each): prefer bursts of ≤ 8–12
    frames and clip large scenes.
  - Idle choreographies that pause while the pointer is over the demo never run after a mouse step:
    capture idle before any pointer step, or in its own call.
  - Humans can run the same capture: \`node .subharness/tools/preview/cli.ts <slug> --dpr 2 --steps '<json>'\`.
- Shell: the Bash tool's working directory persists between calls — use absolute paths or
  \`cd <root> && ...\` in every command.

## Motion integration rules
- Per-frame bridge: never push per-frame values through React state. Read motion values (\`.get()\`,
  \`.getVelocity()\`) or DOM rects inside one frame callback and write vgpu uniforms/storage there.
- One clock: drive vgpu from Motion's frameloop instead of frameLoop — \`frame.render(tick, true)\`
  (keepAlive), or \`frame.postRender(tick, true)\` when the GPU needs final DOM geometry (Motion writes
  styles in render; its steps run read → resolveKeyframes → preUpdate → update → preRender → render →
  postRender). In the tick: \`clock(gpu).advance(Math.min(frameData.delta, 50) / 1000)\` (delta spikes
  after a hidden tab), then \`frame(gpu, ...)\`. Cancel with \`cancelFrame(tick)\` on dispose. Wrap
  the tick so a throwing frame disposes once and rethrows via \`queueMicrotask\` — otherwise it throws
  every frame. (docs/topics/external-ticker.docs.md shows the pattern with \`frame.update\`.)

## DOM content, idle choreography, and controls
- An idle/autoplay choreography (so the gallery card is alive) must pause while the pointer is over
  the demo, a descendant has :focus-visible, an element is hovered or pressed, or a user-opened
  dialog is open — and must never move focus or replace the focused element.
- A dialog that leaves the lil-gui controls reachable is non-modal: no \`aria-modal\`.
- lil-gui (0.21, installed) for tweakables and actions (functions become buttons):
  \`new GUI({ title, container, width })\` with \`Object.assign(gui.domElement.style, { position: 'absolute',
  top: '16px', right: '16px', zIndex: '10' })\` inside the example root; start it closed when it would
  cover content (narrow viewports); \`gui.destroy()\` in dispose. Sync programmatic changes with
  \`controller.updateDisplay()\`, not \`.listen()\` (it polls every frame). lil-gui 0.21 DOM: root
  \`.lil-gui.lil-root\`, title \`.lil-title\`, width via the \`--width\` CSS variable; \`onOpenClose\` also
  fires for folders (compare its argument with the root). If a moving subject (an orb) can rest under
  the panel, fade the panel while they overlap. Never build custom HTML/React control panels.

## GPU rules for examples
- Compile/prewarm output effects with \`{ colors: [output.format] }\`; the canvas format is never
  hardcoded ("GPU rules for all vgpu code", above).
- CI renders thumbnails on Mesa lavapipe (a CPU renderer) in compatibility mode: the compat rules
  for shaders in "GPU rules for all vgpu code", above, apply, and limits are the defaults unless meta.thumb
  requests more (storage buffers in the vertex stage need
  \`requiredLimits: { maxStorageBuffersInVertexStage: 1 }\` in both init() and meta.thumb, like
  spiral-galaxy).
- Compatibility mode also rejects \`@interpolate(flat)\` without \`either\` (write
  \`@interpolate(flat, either)\` or use default interpolation), \`linear\`/\`sample\` interpolation,
  \`sample_index\`/\`sample_mask\`, and cube-array textures. Metal accepts all of these, so neither
  capture_preview nor render_thumbnail catches them — verify_example's lint and the Mesa run do.
- \`r32float\`, \`rg32float\` and \`rgba32float\` cannot be sampled with linear filtering without the
  float32-filterable feature — use \`rgba16float\` for fields sampled bilinearly (fluid dye/velocity).
- Instanced sprites/quads: draw a 4-vertex \`triangle-strip\` (\`topology: 'triangle-strip'\`,
  \`vertices: 4\`, no vertex buffers) instead of a 6-vertex list — it halved the dominant pass in
  spring-choreography. Particle fill rate, not compute, usually dominates.
- SDF necks between two parallel walls (liquid bridges, merged cards): a polynomial smooth-min only
  blends about k/4 into a corner, so a bar smin'd between two walls reads as an "H". Use a
  circular-arc fillet union (tangent to both walls, radius tied to the gap) for resting necks; keep
  smooth-min for bodies that overlap.
- Quarter-resolution bloom: sample the bright pass with four thresholded taps at ±1 scene texel per
  quarter texel; a single bilinear tap aliases one-pixel rims into shimmer.
- WGSL reserves many everyday words as identifiers (e.g. \`target\`, \`filter\`, \`sample\`, \`mod\`,
  \`self\`, \`ref\`, \`common\`, \`final\`, \`module\`, \`handle\`); pick descriptive names.
- Grid fluid solvers: free-slip velocity walls also need a zero-gradient dye boundary, or clamped
  backtraces re-feed stagnant dye into a bright line along the walls. Half-float render targets
  (rg16float/r16float/rgba16float) with filtering work on Mesa compat.
- Thumbnails must be deterministic run to run: make particle state a closed-form function of time
  where possible (and keep meta.thumb.warmupFrames low — lavapipe is slow at 1600×900), drive
  simulations with a fixed dt and fixed iteration counts, never read unwritten targets, and splat
  with fixed-point \`atomicAdd\` on i32/u32 (WGSL has no float atomics).
- Budget: at 1280×720 dpr 2 on this Mac, keep \`gpuSubmitToDoneMs\` p95 ≤ 8 ms (liquid-layout: ~6 ms).
  Expose quality/count in lil-gui and default to what meets the budget.
- Read the vgpu docs for every API you use (inside apps/docs): guides by file name —
  \`pnpm exec vgpu docs cat concepts-frames.md\` (also concepts-passes, concepts-effects,
  concepts-draws, external-ticker, performance-patterns) — and API pages by path —
  \`pnpm exec vgpu docs cat /vgpu/draw.docs.md\` (compute, effect, target, uniforms, surface, clock,
  texture). \`vgpu docs find <term>\` maps symbols to pages; a bare \`draw\` is "Symbol not found". References: registry/examples/fluid (compute solver, pointer input),
  registry/examples/spiral-galaxy (compute particles, instanced quads, HDR bloom chain, lil-gui, thorough tests),
  registry/examples/liquid-layout (Motion + DOM + frame.postRender clock, store pattern, idle choreography),
  registry/examples/spring-choreography (Motion spring/stagger LUTs, animate() timeline controls, 262k–1M
  compute particles, triangle-strip sparks, deterministic superposition).
`.trim();

export const exampleBuilderNotes = `
# Builder notes: tools, Motion facts, thumbnails and budgets

Paths below are relative to apps/docs unless they start at the repo root.

## Builder tools
- render_thumbnail — card + hero through render-thumbnail.ts on the local GPU in ~2 s, into
  .context/thumbs/<slug>/, with determinism (\`repeat: 2\`), what changed since the previous preview,
  and a coarse Metal-vs-committed-Mesa difference (~5–10% is normal). Use it to pick the thumbnail
  moment; only the Mesa check decides baselines.
- \`node .subharness/tools/thumbs/mesa.ts <slug> [--update]\` (Bash; background it) — CI's exact
  thumbnail renderer: the pinned linux/amd64 Mesa lavapipe image from infra/snapshots/Dockerfile, in
  a long-lived container that keeps its install and build. It takes a few minutes the first time
  (image build + amd64 install), ~15–30 s after. Without --update it runs
  \`thumbs:check\` against your PNGs and saves diffs to .context/thumbs/<slug>/ on failure.
  (\`pnpm thumbs:docker\` is broken: its image runs the test suite, which needs git.) If it reports
  "Cannot connect to the Docker daemon", start Docker Desktop with \`open -a Docker\` and poll
  \`docker info\` for up to a few minutes; if it still will not start, commit your Metal-rendered PNGs,
  and say in the report that the Mesa check is pending so the lead runs it (Metal renders often pass
  the 2% check, but not always).
- verify_example — the pre-commit checklist in one call (10–20 s): a WGSL compatibility-mode lint,
  focused vitest, import boundaries, vocabulary, filenames, apps/docs typecheck, ingest (commit what
  it regenerates), budget entry and PNGs present, and tree hygiene.
- bundle_report — after \`pnpm --filter docs build\`: every route's gzip vs budget in one pass (the repo
  checker stops at the first failure), the target route's chunks with gzip size, content hints and
  sharing routes (for the \`$comment\`), the delta against the latest green canary CI run, and a
  proposed budget entry. Manual fallback: run scripts/check-example-bundles.mjs with
  \`VGPU_EXAMPLE_BUDGETS_FILE\` pointing at a copy with loosened baselines, and read CI's numbers with
  \`gh api repos/vercel-labs/vgpu/actions/jobs/<docs-app-build job id>/logs\`.

## Motion (installed: motion 12.43.0 in apps/docs)
- React API: \`motion/react\` (motion.div, layout, layoutId, LayoutGroup, AnimatePresence, drag props,
  useMotionValue, useSpring, useVelocity, useTransform, useAnimate, useReducedMotion, MotionConfig,
  LazyMotion/m). Vanilla: \`motion\` (animate + sequences/controls, spring, stagger, frame/cancelFrame,
  frameData, motionValue, springValue, hover, press, inView, scroll, transform, mix). Declarations
  (repo root): node_modules/.pnpm/motion-dom@12.43.0/node_modules/motion-dom/dist/index.d.ts
  (primitives) and node_modules/.pnpm/framer-motion@12.43.0*/node_modules/framer-motion/dist/index.d.ts
  (React). WebFetch motion.dev docs when behaviour is unclear.
- Size: motion/react with layout, drag and presence cost ~45 KB gzip in liquid-layout; vanilla
  \`motion\` core ~25 KB (spring-choreography). Use vanilla \`motion\` when no React-only feature is
  needed. Drag exists only in motion/react (no vanilla drag gesture in 12.43). Every new route that
  imports Motion re-splits the shared Motion chunks and moves the other Motion routes' gzip by a few
  KB (spring-choreography moved liquid-layout +2.9 KB) — check their headroom with bundle_report.
- Gestures and layout facts: \`getBoundingClientRect()\` read in postRender includes that frame's
  FLIP transforms, but for a rotated element it is the axis-aligned box (un-rotate with its \`rotate\`
  value). A mouse drag ends with a \`click\` on the dragged element (set a flag in onDragStart, clear
  it in onClick). Motion's press synthesises pointer events for Enter; Space goes straight to
  onClick. Hover ignores touch pointers. During a layoutId handoff both elements exist at once — key
  registries by id and let an unmount remove only its own handle. \`MotionConfig reducedMotion="user"\`
  skips transform/layout animations but still runs opacity.
- Drag and inertia facts (motion 12.43): \`dragConstraints={ref}\` rescales the position on every
  window/element resize from stale measurements and walks the element into a corner over a few
  resizes — pass object constraints computed from measured bounds and rescale yourself in a layout
  effect. Motion finishes a non-spring animation immediately when its keyframes do not change
  (\`canAnimate\`), so \`animate(x, x.get(), { type: 'inertia', velocity })\` does nothing; pass two
  different keyframes (inertia derives its target from velocity × power anyway). Inertia with
  min/max hands over to a bounce spring (bounceStiffness/bounceDamping): the value overshoots the
  bound and springs back — there is no restitution/reflection.

## Thumbnails
- Pick the moment with render_thumbnail (fast, local GPU). Then run the Mesa tool once: without
  --update to check; with --update when the check fails. \`--update\` rewrites a PNG only when it
  differs from the existing one by more than the 2% tolerance, so a baseline rendered anywhere is
  fine if the Mesa check passes. Read both PNGs before committing. Never regenerate other examples'
  baselines.

## Builds and budgets
- \`pnpm --filter docs build\` takes several minutes: run it in the background, once, after the code
  is final. It rewrites apps/docs/next-env.d.ts — \`git checkout apps/docs/next-env.d.ts\` afterwards —
  and \`next dev\` can touch apps/docs/agents.md; never commit either.
- Then bundle_report. Adding an example can shift other routes through chunk factoring (identical
  raw bytes, different gzip); change another route's baseline only if it would exceed its limit in
  CI (check \`ciGzip\` + the shift), and explain it in \`$comment:<slug>-shared-chunks\`. Local gzip
  differs from CI by tens of bytes for some routes (atmosphere reads ~188 B high here); that is
  environmental. When the branch is behind canary, \`localMinusCi\` also includes canary's own changes
  (every route can move by KBs) — compare against your previous same-branch measurement instead:
  byte-identical shared chunks mean the delta is your route's own code.
`.trim();
