# Shader registry

The registry has two kinds of item. `registry/<slug>/` holds a `primitive` (a reusable shader
technique); `registry/examples/<slug>/` holds an `example` (a complete scene). Both declare
`kind` and `slug` in `meta.ts`. Identify an item by **kind and slug**, never the slug alone:
`fft-ocean` is both a primitive and an example. `apps/docs/lib/catalogue.ts` indexes both.

A primitive exports WGSL helpers and structs without uniforms. Its caller declares the uniforms.
A multi-pass primitive also exports the TypeScript that wires the passes; its caller runs them
inside its own frame.

An example that ships a model commits the script that generates it at `demo/model.py`, with a
header that says how to run it and which Blender version, and exactly one exported model that the
example's code imports or fetches. Working files are not committed: no `.blend` files, earlier
versions of the model or intermediate exports. To change the model, change the script and export
again.

## The bar

This registry aims to be the frontier of real-time graphics in the browser: the reference people
judge the state of the art by. Correct is not finished. An example must look amazing and
intentional; a primitive must work, and a simple picture of it is enough.

1. **Every choice in an example's frame is a decision you can state**: the style, the palette, the
   lens, the light, the detail of each model. Commit to one style and carry it through every
   asset: realistic (true proportions, real construction, materials that hold up close) or
   stylised (deliberate cartoon proportions, designed shapes, a controlled palette). Fails: a city
   of realistically proportioned boxes with a window texture. Passes: the same city with modelled
   floors and recessed windows, or a toy city with chunky, rounded proportions and five colours.
2. **Photorealism is not required, but it sells a technique.** When the technique is about light,
   materials, atmosphere or water, prefer a photoreal scene, because that is where a viewer sees it
   work. Fails: an ocean shader shown on a flat blue cartoon sea. Passes: the same shader under a
   low sun, with spray and a horizon in haze.
3. **Models have real construction detail at the scale the camera sees**, and several variants so
   repetition does not show. Render a model alone and look at it before it enters the scene.
   Fails: a street that is one grey plane between identical towers. Passes: lanes, kerbs,
   pavements, crossings, lamps and trees, between buildings with cornices, roof plant and a ground
   floor, no two alike.
4. **Materials are recognisable by how they take light, and a still frame is clean.** Fails:
   metal, stone and plastic that differ only in colour; grain in the shadows; stepped edges on flat
   surfaces. Passes: you can name each material with the colour removed, and a paused frame has
   smooth penumbrae.
5. **The frame is the 3D scene.** No lettering, titles, captions or page-like graphics over the
   picture (the small controls panel aside); text exists only as an object in the world. No human
   figures unless the brief asks for one. Fails: a title card over the hero. Passes: the name on a
   shop sign inside the scene.
6. **A primitive needs only a simple render.** Its page and card show the primitive working on the
   simplest scene that makes it readable; the effort goes to correctness, tests and an easy API.
   Fails: a week of modelling around a blur. Passes: the blur on a checkerboard and a bright dot,
   with tests against a CPU reference.

## Primitives an example needs

When an example needs something no primitive gives, build it as a primitive, in its own pull
request under the example. It needs no paper, but it must be designed for many projects and meet
the same bar as any other primitive.

1. **Build the missing piece as a primitive, not as glue.** Do not stop, and do not leave a
   reusable technique inside the example. Fails: a cloud-shadow pass written into an example's
   `scene.ts`. Passes: a `cloud-shadow-map` primitive the example lists in `uses`.
2. **No paper is required.** An original technique, or a well-known one with no single source, is
   fine. `sources` may be `[]`; `derivation` and `provenance` say it is original and how it works.
   Fails: citing a loosely related paper to fill `sources`. Passes: `sources: []` and a
   `provenance` that says "original" and names each step.
3. **Design it for many projects, not for your scene.** The test: would an example of a different
   subject use it unchanged? Use a general name, inputs instead of your scene's constants, every
   function and struct exported and usable alone, defaults that give a good result untouched.
   Fails: `harbour-fog` with the harbour's height baked in. Passes: `height-fog` with the fog
   height as an input.
4. **The quality bar is the same as any primitive's.** A contract first, a CPU reference written
   independently, GPU tests against it, broken variants shown to fail, a README a person can use
   alone, a card that shows it working, a measured cost. Fails: "original, so tests later".
   Passes: the same checklist as a paper-based primitive.
5. **Write the implementation independently.** Start from the contract, maths and credited papers
   or articles, not third-party implementations. Check licences before using any third-party data,
   keep its notices, and do the [final review](#final-review) only after implementation and tests.
6. **Scene-specific composition stays glue.** A primitive earns its place when it would be reused;
   do not split a scene into primitives for the count. Fails: `harbour-scene-lighting`. Passes:
   the harbour's light setup in the example, using general primitives.
7. **Extend an existing primitive only by a small, backwards-compatible change.** Anything larger
   is a new primitive. Fails: changing a primitive's defaults so its other users render
   differently. Passes: a new optional input whose default keeps today's result.

## The metadata of an item

`meta.ts` exports `meta`, typed with `as const satisfies PrimitiveItemMeta` (or `ExampleItemMeta`)
from `apps/docs/lib/item-meta.ts`, so a wrong or missing field fails `pnpm typecheck`.
`category` is one of the values of `itemCategories` in that file.

| Field | Primitive | What it holds |
| --- | --- | --- |
| `slug`, `title`, `kind`, `description` | required | The folder name, a display name, `'primitive'`, and what the item draws and exports. |
| `category` | required | The family, from `itemCategories`. |
| `dependencies` | required | The npm packages the installed files import, without versions (`['vgpu']`; `[]` when none). |
| `files` | required | The item's files by role (below). |
| `sources` | required | The papers, articles or talks it follows: `title`, `authors`, `year`, and `url` or `doi`; `[]` for an original primitive. |
| `derivation` | required | `equations` in the convention of the code; `extractedFrom` names the repository folder it was extracted from, when it was. |
| `licence`, `provenance` | required | The licence, and where the code and the maths came from. |
| `attribution` | when applicable | For each third-party asset or table, record `what`, `licence`, `url`, `notice` (credit) and `noticeFiles` (all licence files or source headers). |
| `avoidNames` | optional | Names that must not appear as aliases. |
| `frameMs` | required | Measured milliseconds per frame, `null` when not measured; the machine and the date go in a comment. |
| `uses` | optional | The primitives the installed files import (next section). |
| `thumb` | optional | What the preview needs to show the item over time. |
| `otherCostsMs` | optional | Other measured times, named by what they time (`null` when not measured). |

An example that only uses shaders from its `uses` list can omit `files.wgsl` and provide its TypeScript entry instead.
An example needs `slug`, `title`, `description`, `kind: 'example'` and `files`. Use `page.tsx`
for its live scene. The website lists active examples at `/examples/<slug>`.

A downloadable example also declares `apiOrder` (zero-based), `tags`, `capabilities` and an
ordered `files` array starting with `index.tsx`, its live entry. Keep existing positions and file
order stable: they are part of the frozen v1 API. Never add a scene to that API implicitly.
Downloads retain `/preview/<slug>`; other examples use `/preview/examples/<slug>`.
To retire a v1 scene from the live registry, map its slug to its replacement in
`lib/retired-examples.mjs` and run `pnpm registry:index`. Keep its v1 files and metadata intact.

For items with role-based files, `files` has one key per role: `wgsl` (the shared WGSL), `passes`, `typescript`, `demo`, `page` and
`tests`. The roles `wgsl`, `passes` and `typescript` are installed with the item; `demo`, `page` and
`tests` are not. A file with no role is installed, except `meta.ts`, `render-thumbnail.ts`,
`page.tsx`, `demo/**` and `*.test.ts`.

Run `pnpm registry:index` after changing membership or entry points. Commit the generated
slug lists, loaders and metadata imports, including the download views in `example-slugs.ts`
and `example-components.ts`. Resolve conflicts by regenerating, not editing the lists.

## Using another item

`uses` lists the primitives that the installed files of an item import. Installing an item will copy
them too (not built yet). The import rule:

- An installed file imports packages, files of its own folder, and the primitives in `uses`. It
  imports nothing else from the repository.
- A demo, a page, a test or `render-thumbnail.ts` may also import any primitive, and the folder named
  in `derivation.extractedFrom`. It never imports another example.
- Every primitive in `uses` is imported by at least one installed file.
- `uses` names primitives only, and no primitive reaches itself through `uses`.
- `dependencies` is exactly the set of packages the installed files import (`vgpu/node` counts as
  `vgpu`; `node:` modules do not count).

Downloadable examples declare no `uses` yet. Their own import check, `apps/docs/scripts/check-example-imports.mjs`,
still applies, and `pnpm registry:check` also verifies that none of their installed files imports
another item.

## Rules every item follows

1. **No resources in the shared WGSL.** A file that exports functions or structs declares no
   `@group`, `@binding`, `var<uniform>` or entry point. The shader that uses it declares the
   uniforms, typed with the exported structs.
2. **An item with passes exports a factory.** `create<Name>(gpu, options)` returns an object. It
   may be `async` when pipelines must be compiled first.
3. **The caller owns the frame.** The item never calls `frame()` or `frameLoop()`, never reads or
   advances the clock, never presents, and never submits on its own. It exposes
   `encode(frame, ...)`, which adds its passes where the caller calls it.
4. **Time is an argument, in seconds.** The result for a given time does not depend on earlier
   calls. An item whose purpose is to accumulate over frames (foam that fades) is the
   exception: it takes the seconds since its previous call, says so in its README, and exposes
   `reset()`.
5. **The item owns its internal resources and nothing else.** It exposes `dispose()`, and
   `resize(size)` when something it owns depends on the output size. It does not modify its
   inputs.
6. **Inputs and outputs are explicit.** Arguments of `encode` go in; anything the caller may reuse
   is a read-only property. Values that change per frame go through `set({...})`.
7. **Names carry the item's prefix** (`createPyramidBloom`, `pyramidBloomDownsample`), so two items
   of one category can be used together.
8. **Tested against an independent reference.** The maths is checked on a real GPU against a CPU
   reference written from the contract, not from the shader; the tests are shown to fail on
   broken variants of the shader before the item is accepted.

## What an item's contract must answer before any code is written

- Which sources, and which equations, in which convention: units, axes, signs, the direction things
  move in. One worked value a reader can check by hand.
- What the item exports, with exact names and types, and what each default is.
- What happens when a parameter changes, when the output is resized, and when a read or a compile
  fails.
- What the caller must not do (call it twice per frame, reuse an array, read a property too early)
  and what error says so.
- What it costs: passes per frame, memory, and the limits it relies on.
- What a correct result looks like in a picture, and which test would fail if it were wrong.

## The README of an item

Every item has a `README.md` that a person can read in one minute. Use this shape and nothing else:

```md
# <item-name>

One sentence: what it does, in plain words. Credit and link the original paper or article when applicable.

## Use
The smallest snippet that works, copied from code that runs. WGSL first when the item is used
from a shader, then TypeScript.

## Options
A table: name, default, what it changes. Leave the section out when there are none.

## Resize and cleanup
Only for items that own render targets: the two or three calls, as a snippet.

## Keep in mind
Three to five bullets. Each is one plain sentence about something the user will run into.

## Check
The one command that runs its tests.
```

Rules for the text:
- Say what the user sees or has to do, not how the item works inside. The maths belongs in
  `meta.ts` and in comments next to the code.
- Plain sentences. Explain a term where it first appears, or do not use it.
- A snippet instead of a paragraph whenever there is a choice.
- 40 lines at most, snippets included.

## The preview of an item

The registry renders `<slug>.card.png` (1280 x 720), and `<item>.hero.png` (1600 x 900) for `kind: 'example'`. The previews are pre-rendered
and committed. Downloadable examples keep `public/examples/` and `pnpm --filter docs thumbs:check`;
all others use `public/registry/` and `pnpm --filter docs registry:thumbs -- --check`. This keeps
existing URLs stable even when a primitive and a downloadable example share a slug.

- The item draws its picture in `render-thumbnail.ts`, which exports `renderThumbnail(gpu, output, options)`
  like the examples'. It reuses the code of `demo/render.ts` through `demo/picture.ts`; it does not copy it.
  What an item needs to show itself over time (the foam's history) goes in `meta.thumb`.
- Render non-download items with `pnpm --filter docs registry:thumbs`, `-- --only <item>` (one),
  `-- --check` (compare with the committed pictures, change nothing) or `-- --preview-dir <dir>`
  (write the pictures to <dir> instead, to look at them). It is the script of the examples'
  thumbnails, pointed at this folder.
- The committed files come from the CI container, not from your GPU. The `registry-previews` lane of CI
  compares changed items and their importers on registry PRs, and every preview on pushes to
  `canary` and `main`. Its `registry-thumb-comparison` artifact
  holds `<item>.<size>.actual.png` for each checked preview and a `.diff.png` for each one that differs. To
  add or update a preview without Docker: push, download the artifact
  (`gh run download <run-id> -n registry-thumb-comparison -D <dir>`), copy each `.actual.png` over
  `apps/docs/public/registry/<item>.<size>.png`, commit, and push again until the check passes.
  A native render is only for looking, and so is `pnpm registry:thumbs:docker`: its image is not the
  one CI uses.
- `pnpm registry:check` fails for an item without `render-thumbnail.ts` or without its committed
  pictures; it does not render them.

## Checking an item

`pnpm registry:check [item] [--demo <dir>]` accepts a slug or a folder such as `examples/fft-ocean`. For each item:

- the shared WGSL declares no resources or entry points;
- `README.md` follows the example or primitive template and is at most 40 lines;
- `meta.ts` has a `slug` equal to the folder name and a valid `kind`;
- `render-thumbnail.ts` and the committed preview pictures exist;
- the imports follow `uses`, and `dependencies` equals the packages the installed files import;
- the tests pass.

Every run also checks the catalogue: the generated index matches a fresh `pnpm registry:index`
(`--check`; a test of `scripts/check-registry.test.ts` checks it too, in `pnpm test:fast`), every slug in `uses` names a primitive, and `uses` has no cycle. A run
over all items also checks that no downloadable example imports another item from an installed file.
`--demo <dir>` also runs each item's `demo/render.ts` into `<dir>`.

## Final review

For a new primitive or a change to its algorithm, follow this order:

1. **Implement and test first.** Credit the original authors in `sources` and the README. Preserve
   licences and notices. Do not search for, read or use patent documents during design or coding.
2. **Ask an independent agent to check for patents before opening the PR.** Give it the finished
   code, tests and sources. It searches by technique, author and assignee, and compares specific
   claims to the actual operations, not just the title. It answers in functional terms only: which
   items are clear, and for a concern, which behaviour of the code it is about.
3. **Resolve concerns yourself.** The work stays with the agent that developed it. Remove or rewrite
   that behaviour from what it has to do, test it, and have the independent agent check the new
   version. If a concern still remains, bring it to the maintainer; do not publish a questionable
   version with a warning label.

Keep search records, patent links and assessments out of the repository, PR and published files, and
do not send them to the developing agent: not having seen them is what leaves it free to do
follow-ups. If it has come across such material anyway, it says so, and the maintainer decides
whether it carries on. This is an engineering check, not a promise
of IP clearance or fitness for a particular use. The registry distributes items as-is under their
original licences. Pull eligibility checks file completeness, dependencies, tooling and notices.
