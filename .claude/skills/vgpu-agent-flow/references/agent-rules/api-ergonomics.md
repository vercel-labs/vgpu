# How to judge an API shape

vgpu is used mostly by AI coding agents copying examples from bundled docs. Judge API shapes by:
1. Guessability — an agent that has seen the rest of vgpu writes the correct call on the first try (names, argument order, free-function style `fn(gpu, opts)`).
2. One obvious way — no near-duplicate entry points that differ subtly.
3. Loud, fixable failures — misuse throws a VGPU-* error at the call site with a fix, or fails to typecheck; never silently renders wrong.
4. Explicit over magic — defaults are documented values, no hidden global state, no order-dependent side effects.
5. Documentability — the whole contract fits a DOCS-TEMPLATE table and a short example.
6. Consistency with existing vgpu vocabulary (Gpu, Surface, Target, Effect, Draw, Compute, Frame, pass, computePass, dispatch, set, bundle) and tree-shakeable free functions.
7. Migration cost for existing users and room to extend later without breaking changes.
