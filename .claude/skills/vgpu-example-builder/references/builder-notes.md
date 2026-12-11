# Builder notes: tools, Motion facts, thumbnails and budgets

Paths below are relative to apps/docs unless they start at the repo root.

## Builder tools
All of these run from the repo root and print JSON. `scripts/agent-tools/example/cli.ts` holds the
three example commands.

- example thumbnail — `node scripts/agent-tools/example/cli.ts thumbnail <slug> [--repeat 2]`: card + hero through render-thumbnail.ts on the local GPU in ~2 s, into
  .context/thumbs/<slug>/, with determinism (`--repeat 2`), the PNG paths to open, what changed since the previous preview,
  and a coarse Metal-vs-committed-Mesa difference (~5–10% is normal). Use it to pick the thumbnail
  moment; only the Mesa check decides baselines.
- `node scripts/agent-tools/thumbs/mesa.ts <slug> [--update]` (Bash; background it) — CI's exact
  thumbnail renderer: the pinned linux/amd64 Mesa lavapipe image from infra/snapshots/Dockerfile, in
  a long-lived container that keeps its install and build. It takes a few minutes the first time
  (image build + amd64 install), ~15–30 s after. Without --update it runs
  `thumbs:check` against your PNGs and saves diffs to .context/thumbs/<slug>/ on failure.
  (`pnpm thumbs:docker` is broken: its image runs the test suite, which needs git.) If it reports
  "Cannot connect to the Docker daemon", start Docker Desktop with `open -a Docker` and poll
  `docker info` for up to a few minutes; if it still will not start, commit your Metal-rendered PNGs,
  and say in the report that the Mesa check is pending so the lead runs it (Metal renders often pass
  the 2% check, but not always).
- example verify — `node scripts/agent-tools/example/cli.ts verify <slug> [--no-typecheck]`: the pre-commit checklist in one call (10–20 s): a WGSL compatibility-mode lint,
  focused vitest, import boundaries, vocabulary, filenames, apps/docs typecheck, ingest (commit what
  it regenerates), budget entry and PNGs present, and tree hygiene.
- example bundle — `node scripts/agent-tools/example/cli.ts bundle [<slug>] [--no-ci]`, after `pnpm --filter docs build`: every route's gzip vs budget in one pass (the repo
  checker stops at the first failure), the target route's chunks with gzip size, content hints and
  sharing routes (for the `$comment`), the delta against the latest green canary CI run, and a
  proposed budget entry. Manual fallback: run scripts/check-example-bundles.mjs with
  `VGPU_EXAMPLE_BUDGETS_FILE` pointing at a copy with loosened baselines, and read CI's numbers with
  `gh api repos/vercel-labs/vgpu/actions/jobs/<docs-app-build job id>/logs`.

## Motion (installed: motion 12.43.0 in apps/docs)
- React API: `motion/react` (motion.div, layout, layoutId, LayoutGroup, AnimatePresence, drag props,
  useMotionValue, useSpring, useVelocity, useTransform, useAnimate, useReducedMotion, MotionConfig,
  LazyMotion/m). Vanilla: `motion` (animate + sequences/controls, spring, stagger, frame/cancelFrame,
  frameData, motionValue, springValue, hover, press, inView, scroll, transform, mix). Declarations
  (repo root): node_modules/.pnpm/motion-dom@12.43.0/node_modules/motion-dom/dist/index.d.ts
  (primitives) and node_modules/.pnpm/framer-motion@12.43.0*/node_modules/framer-motion/dist/index.d.ts
  (React). WebFetch motion.dev docs when behaviour is unclear.
- Size: motion/react with layout, drag and presence cost ~45 KB gzip in liquid-layout; vanilla
  `motion` core ~25 KB (spring-choreography). Use vanilla `motion` when no React-only feature is
  needed. Drag exists only in motion/react (no vanilla drag gesture in 12.43). Every new route that
  imports Motion re-splits the shared Motion chunks and moves the other Motion routes' gzip by a few
  KB (spring-choreography moved liquid-layout +2.9 KB) — check their headroom with example bundle.
- Gestures and layout facts: `getBoundingClientRect()` read in postRender includes that frame's
  FLIP transforms, but for a rotated element it is the axis-aligned box (un-rotate with its `rotate`
  value). A mouse drag ends with a `click` on the dragged element (set a flag in onDragStart, clear
  it in onClick). Motion's press synthesises pointer events for Enter; Space goes straight to
  onClick. Hover ignores touch pointers. During a layoutId handoff both elements exist at once — key
  registries by id and let an unmount remove only its own handle. `MotionConfig reducedMotion="user"`
  skips transform/layout animations but still runs opacity.
- Drag and inertia facts (motion 12.43): `dragConstraints={ref}` rescales the position on every
  window/element resize from stale measurements and walks the element into a corner over a few
  resizes — pass object constraints computed from measured bounds and rescale yourself in a layout
  effect. Motion finishes a non-spring animation immediately when its keyframes do not change
  (`canAnimate`), so `animate(x, x.get(), { type: 'inertia', velocity })` does nothing; pass two
  different keyframes (inertia derives its target from velocity × power anyway). Inertia with
  min/max hands over to a bounce spring (bounceStiffness/bounceDamping): the value overshoots the
  bound and springs back — there is no restitution/reflection.

## Thumbnails
- Pick the moment with example thumbnail (fast, local GPU). Then run the Mesa tool once: without
  --update to check; with --update when the check fails. `--update` rewrites a PNG only when it
  differs from the existing one by more than the 2% tolerance, so a baseline rendered anywhere is
  fine if the Mesa check passes. Read both PNGs before committing. Never regenerate other examples'
  baselines.

## Builds and budgets
- `pnpm --filter docs build` takes several minutes: run it in the background, once, after the code
  is final. It rewrites apps/docs/next-env.d.ts — `git checkout apps/docs/next-env.d.ts` afterwards —
  and `next dev` can touch apps/docs/agents.md; never commit either.
- Then example bundle. Adding an example can shift other routes through chunk factoring (identical
  raw bytes, different gzip); change another route's baseline only if it would exceed its limit in
  CI (check `ciGzip` + the shift), and explain it in `$comment:<slug>-shared-chunks`. Local gzip
  differs from CI by tens of bytes for some routes (atmosphere reads ~188 B high here); that is
  environmental. When the branch is behind canary, `localMinusCi` also includes canary's own changes
  (every route can move by KBs) — compare against your previous same-branch measurement instead:
  byte-identical shared chunks mean the delta is your route's own code.
