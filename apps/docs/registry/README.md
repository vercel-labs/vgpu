# Shader registry

Each folder here is one item, named after its technique (`gerstner-waves`, `pyramid-bloom`). An
item is WGSL helper functions and structs with no uniforms; the shader that uses it declares the
uniforms. An item that needs several passes also exports the TypeScript that wires them, and the
code that uses it only runs it inside its own frame.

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
