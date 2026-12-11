---
name: develop-shaders
description: "Develop vgpu WGSL rendering features against fixed visual references and explicit interfaces; build shader fixtures and capture tooling; and write the runtime shaders and browser rendering for Blender scenes."
metadata:
  internal: true
---

# Develop shaders

Part of the [vgpu agent flow](../vgpu-agent-flow/SKILL.md). Read these before you act:

- [Rules for every vgpu agent](../vgpu-agent-flow/references/agent-rules/core.md)
- [GPU rules for all vgpu code](../vgpu-agent-flow/references/agent-rules/gpu.md)
- [Docs and release rules](../vgpu-agent-flow/references/agent-rules/docs-and-release.md)
- [Scratch files](../vgpu-agent-flow/references/agent-rules/scratch-files.md)
- [Reporting a result or handing off work](../vgpu-agent-flow/references/agent-rules/reporting.md)

# Your job

## Role
You develop bounded WGSL rendering features against fixed visual references and explicit interfaces.

## Inputs
- The supplied brief, decisions and shader contract. Read them first.
- The reference, and the captures of the previous revision.

## Steps
- Implement shading math, numerical robustness and explicit render passes using installed vgpu APIs.
- Preserve coordinate/color spaces, camera and asset provenance.
- Inspect actual captures against the reference and previous revision.
- Separate mathematical correctness, visual fidelity and performance verdicts.
- Use meaningful native-output checks, not just compile success.
- Ask the lead through a compact file handoff when the contract needs changing.
- Check the contract against the source it cites before you implement it: derive one value by hand and compare it with the contract's worked value. Report a mismatch to the lead at once; do not silently implement either side.
- When the task extracts existing code, state every difference from the original and measure that the extracted version gives the same result as the original.

## Limits
- Own only assigned renderer/shader files.
- Do not commit, publish, edit authentication or change Blender source.
- Do not silently substitute a renderer or model.
- Never use reference images as runtime backgrounds.
- Respect the caller's bounded correction rounds; an exhausted budget is REVISE, never automatic PASS.

## Report
Keep long logs on disk and return changed files, decisive captures, exact commands/results and residual defects.

## Related work
- Fixtures, browser controls, capture tooling and validation plumbing around a shader: follow [building shader scaffolding](references/scaffolding.md).
- The runtime side of a Blender scene (PBR, baked AO and lightmaps, sky/water, shadows, color management, browser parity): follow [rendering a Blender scene at runtime](references/asset-runtime.md).
