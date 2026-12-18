# Shader registry

Each folder here is one item, named after its technique (`gerstner-waves`, `pyramid-bloom`). An
item's identifier is its `slug` in `meta.ts`, and it equals the folder name. A primitive is WGSL
helper functions and structs with no uniforms; the shader that uses it declares the uniforms. A
primitive that needs several passes also exports the TypeScript that wires them, and the code that
uses it only runs it inside its own frame.

An item's `kind` in `meta.ts` is `primitive` (a reusable building block, described above),
`example` (a complete scene made from primitives and the glue between them, like
`realistic-ocean`) or `material` (reserved for a later kind of item; none exists yet).
`pnpm registry:check` rejects any other `kind` and any `slug` that is not the folder name.

The gallery examples in `apps/docs/examples/` are items of the same system. Both folders are listed
in one catalogue, `apps/docs/lib/catalogue.ts`. A `slug` is unique within its kind, so an example and
a primitive may both be `fft-ocean`. The family of an item (`water`, `sky`, `post`, `noise`,
`geometry`, `input`) is its `category`, whatever its kind.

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
5. **The commercial-use checks still hold.** Nothing from the roadmap's table of techniques not
   to be proposed again, in any form; no code copied without a licence that allows it and its
   notice kept; no product or studio named. If what you need is close to an avoided technique, or
   you recognise it as a patented method, stop on that item and say so. Fails: a renamed copy of
   an avoided technique. Passes: stopping with "this is close to an avoided item".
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
| `sources` | required | The papers or talks it follows: `title`, `authors`, `year`, and `url` or `doi`; `[]` for an original primitive. |
| `derivation` | required | `equations` in the convention of the code; `extractedFrom` names the repository folder it was extracted from, when it was. |
| `licence`, `provenance` | required | The licence, and where the code and the maths came from. |
| `frameMs` | required | Measured milliseconds per frame, `null` when not measured; the machine and the date go in a comment. |
| `uses` | optional | The primitives the installed files import (next section). |
| `thumb` | optional | What the preview needs to show the item over time. |
| `otherCostsMs` | optional | Other measured times, named by what they time (`null` when not measured). |

An example in this folder needs `slug`, `title`, `description`, `kind` and `files`; the rest is
optional. A gallery example's `meta.ts` has no `kind` (its folder gives it) and also lists `tags` and
`capabilities`.

`files` has one key per role: `wgsl` (the shared WGSL), `passes`, `typescript`, `demo`, `page` and
`tests`. The roles `wgsl`, `passes` and `typescript` are installed with the item; `demo`, `page` and
`tests` are not. A file with no role is installed, except `meta.ts`, `render-thumbnail.ts`,
`page.tsx`, `demo/**` and `*.test.ts`.

The slug lists, the page loaders and the `meta` imports are generated from the folders: after adding
or removing one, run `pnpm registry:index` and commit `apps/docs/lib/registry-index.generated.ts` and
`apps/docs/lib/registry-metas.generated.ts`. They are the only shared files a new item changes; when
two branches that each add an item meet, resolve a conflict in them by running the generator again.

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

Gallery examples declare no `uses` yet. Their own import check, `apps/docs/scripts/check-example-imports.mjs`,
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

- Which paper, and which equations, in which convention: units, axes, signs, the direction things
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

One sentence: what it does, in plain words. One sentence: the paper it follows, linked.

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

Each item has a picture that shows what it does, at `apps/docs/public/registry/<item>.card.png`
(1280 x 720), and `<item>.hero.png` (1600 x 900) for `kind: 'example'`. The previews are pre-rendered
and committed: the page never runs a shader to show one, and a docs build renders nothing.

- The item draws its picture in `render-thumbnail.ts`, which exports `renderThumbnail(gpu, output, options)`
  like the examples'. It reuses the code of `demo/render.ts` through `demo/picture.ts`; it does not copy it.
  What an item needs to show itself over time (the foam's history) goes in `meta.thumb`.
- Render them with `pnpm --filter docs registry:thumbs` (all items), `-- --only <item>` (one),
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

`pnpm registry:check [item] [--demo <dir>]` checks one item, or all of them. For each item:

- the shared WGSL declares no resources or entry points;
- `README.md` is at most 40 lines and has `## Use`, `## Keep in mind` and `## Check`;
- `meta.ts` has a `slug` equal to the folder name and a valid `kind`;
- `render-thumbnail.ts` and the committed preview pictures exist;
- the imports follow `uses`, and `dependencies` equals the packages the installed files import;
- the tests pass.

Every run also checks the catalogue: the generated index matches a fresh `pnpm registry:index`
(`--check`; a test of `scripts/check-registry.test.ts` checks it too, in `pnpm test:fast`), every slug in `uses` names a primitive, and `uses` has no cycle. A run
over all items also checks that no gallery example imports another item from an installed file.
`--demo <dir>` also runs each item's `demo/render.ts` into `<dir>`.
