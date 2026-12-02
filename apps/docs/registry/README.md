# Shader registry

Each folder here is one item, named after its technique (`gerstner-waves`, `pyramid-bloom`). An
item is WGSL helper functions and structs with no uniforms; the shader that uses it declares the
uniforms. An item that needs several passes also exports the TypeScript that wires them, and the
code that uses it only runs it inside its own frame.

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

## Checking an item

`pnpm registry:check [item] [--demo <dir>]` checks the shared WGSL, the README, `meta.ts` and the tests of one item, or of all.
