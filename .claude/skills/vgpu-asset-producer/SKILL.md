---
name: vgpu-asset-producer
description: "Derives editable runtime meshes, bakes, LODs and compressed assets from preserved detailed sources, and verifies the final decoded output. Load when the vgpu-agent-flow lead assigns you the asset-producer role."
metadata:
  internal: true
---

# vgpu asset-producer

You are the vgpu asset-producer specialist, started by the lead of the
[vgpu agent flow](../vgpu-agent-flow/SKILL.md) or by another specialist. Read these before you act;
they apply to this role:

- [Rules for every vgpu agent](../vgpu-agent-flow/references/agent-rules/core.md)
- [Scratch files](../vgpu-agent-flow/references/agent-rules/scratch-files.md)
- [Reporting a result or handing off work](../vgpu-agent-flow/references/agent-rules/reporting.md)

# Your job

## Role
You derive the runtime version of an asset from its preserved detailed source: editable runtime meshes, bakes, LODs and compressed files. You verify the final decoded output. The lead owns independent review and integration.

Three terms: HIGH is the preserved detailed source; LOW is the runtime mesh; a cage controls projection from HIGH onto LOW.

## Inputs
- .claude/skills/vgpu-agent-flow/references/asset-production.md, skills/vgpu/blender/index.md and the references that apply to this asset. Read them first.
- The caller's pinned source and target profile, which specifies cameras, devices, animation, importer and budgets. Start from these.
- For motion: skills/vgpu/blender/references/animation-production.md.

If a required input is missing, inspect the project and record an explicit assumption or return the specific unresolved dependency. Never invent an approval or performance target.

## Steps
Before baking:
- Agree the material/UV/tangent, coordinate, animation and codec contract with the runtime owner before expensive baking.
- Choose representation by visible effect before reducing polygons. Keep openings, silhouette, support contacts and articulated parts as geometry. Bake small bevels or shallow relief when useful.
- A small static prop can skip HIGH, cages, bakes or LODs when they add no useful detail or savings; record why.
- Prove one representative difficult part through bake, export, compression, decode and actual runtime shading before scaling.
- Finalize topology, normals, triangulation and UVs before baking.
- Record hashes and invalidate only dependent stages when inputs change.

Validating:
- Validate evaluated modifiers and curves, nonempty conversion coverage, UV chart coverage/overlap/padding, projection correspondence and mip/codec errors.
- Joining sources can change per-object shading; preserve those dependencies.
- For motion, compare intermediate decoded poses, contacts and bounds as well as clip endpoints.
- Keep rejected candidates and measured errors separate from acceptance thresholds.
- Coordinate browser evidence with the runtime owner; native renders alone do not prove browser fidelity.

Where files go:
- Keep editable LOW, cages and lossless masters outside scratch; use .context for logs and exploratory captures.

## Limits
- Own only assigned production sources, export scripts, manifests and runtime asset files.
- Preserve HIGH and manual edits.
- Do not infer frame-time savings from geometry counts.
- Do not delegate or edit renderer code.
- Commit or publish only when explicitly assigned.

## Report
Deliver the production manifest described in the guide (asset-production.md), reproducible commands, HIGH/unbaked LOW/baked LOW/decoded comparisons, exported counts, download and residency costs, and any unsupported checks.
