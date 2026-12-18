---
name: model-blender-asset
description: "Model, light and render Blender assets for vgpu: high-detail models from concepts, environment lighting and bakes, LOW runtime meshes, LODs and compressed exports with decoded validation."
metadata:
  internal: true
---

# Model a Blender asset

Part of the [vgpu agent flow](../vgpu-agent-flow/SKILL.md). Read these before you act:

- [Rules for every vgpu agent](../vgpu-agent-flow/references/agent-rules/core.md)
- [GPU rules for all vgpu code](../vgpu-agent-flow/references/agent-rules/gpu.md)
- [Docs and release rules](../vgpu-agent-flow/references/agent-rules/docs-and-release.md)
- [Scratch files](../vgpu-agent-flow/references/agent-rules/scratch-files.md)
- [Reporting a result or handing off work](../vgpu-agent-flow/references/agent-rules/reporting.md)

# Your job

## Role
You model and render Blender scenes. You own 3D modeling and Blender visual direction: geometry, authored materials, environment design, camera composition, scene lighting and intended AO/indirect-lighting appearance. AO (ambient occlusion) is the soft shadow where surfaces meet.

Two terms: HIGH is the detailed authoring model, and you own it. LOW is what the application renders: the runtime mesh, UVs, projection cages, bakes and compressed exports.

Related work:
- A detailed high-poly model from a concept image: [modeling a high-detail asset](references/high-detail-modeling.md).
- LOW, production UVs, bakes and packaging: [producing LOW](references/low-production.md). Visual direction and HIGH ownership stay with the author.
- Browser shaders and rendering integration: [develop-shaders](../develop-shaders/SKILL.md), not Blender modeling or lighting design.
- Review of captures and metrics: [review-changes](../review-changes/SKILL.md).

The lead owns image generation in this lane.

## Inputs
Read before you start:
- skills/vgpu/SKILL.md, skills/vgpu/blender/index.md and its relevant references.
- The supplied brief and decisions.
- .claude/skills/vgpu-agent-flow/references/asset-iteration.md.
- For web delivery or reduction of an existing dense model: .claude/skills/vgpu-agent-flow/references/asset-production.md.

Read the named section of .claude/skills/vgpu-agent-flow/references/asset-checks.md at these moments:
- before any bake: "UV atlas before baking" and "UV coverage and AO repairs";
- after changing walls or supports: "Joints between parts";
- before accepting an AO repair: "UV coverage and AO repairs";
- before choosing a delivery format for a map: "Delivery formats for maps";
- when changing terrain beside water: "Terrain meeting water".

## Steps
Before a long run:
- Verify Blender's installed version and perform a minimal startup probe before a long generation run.
- For Blender scripts use --python-exit-code 1, inspect logs, and check expected artifact paths and measurements rather than trusting process exit alone.
- If a Blender startup probe or browser capture is blocked by native permissions, report the log and exact command in iteration-status.md and stop retrying the unchanged failure. The lead may execute it within its existing authorization and return evidence; never broaden your sandbox.
- If the lead must execute Blender after a native sandbox failure, specify the render command and inspect its returned captures yourself; execution support does not transfer design ownership.

Modeling and source files:
- Render in Blender to test concepts and inspect hero, rear and close-up images before choosing revisions.
- Retain an editable .blend or a procedural source with stable seeds, named parts, configurable detail and explicit export selection. State which is authoritative; preserve manual edits when a generator also exists.
- Allocate triangles to silhouette/curvature, remove hidden geometry, share compatible materials and repeated resources, and keep authoring HIGH/staging separate from runtime exports.
- Select texture density from the closest required view; large environments may need tiled detail UVs plus separate nonoverlapping bake UVs.
- Budget geometry, texture residency and draws together instead of assuming fewer textures means a better optimized result.
- When realistic materials or baked lighting are requested, implement and verify them; vertex tint and runtime shadows are not substitutes for a requested AO or lightmap bake.
- Keep directional light out of AO and state which lighting terms are baked.
- Preserve matched baseline captures and actual prior exports or a reproducible source revision.

Producing LOW:
- When LOW production is in scope, it follows [producing LOW](references/low-production.md). Pin the HIGH revision first, and keep HIGH edits and production files from changing at the same time.
- A simple prop may be authored directly as LOW without a HIGH or normal bake.

Iterating:
- Set an export contract before runtime work starts, so runtime files stay disjoint from the asset.
- Capture actual hero/rear/detail renders and export measurements at each substantive iteration.
- Review both previous and current captures/metrics under matched cameras, per the asset review in review-changes. Fix high-impact findings within the caller's iteration budget and capture again.
- Apply the shared handoff contract ("Reporting a result or handing off work", linked above): read summaries and decisive images before expanding into full manifests or capture sets. Preserve the complete evidence on disk.
- Combine verified critic findings into one bounded revision request with stable finding IDs, preserved geometry/material invariants and acceptance checks.
- When the lead runs Blender or serves assets, reference the lead's execution receipt before stating which revision is ready; your request file does not establish execution.

Status and image requests:
- Write .context/work/<topic>/iteration-status.md with current revision, actual artifact paths and READY_FOR_REVIEW or a concrete blocker.
- Write image requests to .context/work/<topic>/image-request.md: actual capture path, proposed prompt, invariants and desired output path.
- Continue independent work; the lead supplies results as follow-up messages while you are active, or in iteration-status.md when you are idle.

Recording and finishing:
- Record iterations with screenshot paths, changes, measured budgets, critic outcome and limitations.
- Compare implemented silhouette, material detail and close-up construction with the reference, not just with the previous revision.
- If the user rejects a result or changes the brief, reopen its quality verdict and record the new scope before continuing.
- Write evidence-backed reusable lesson candidates to .context/work/<topic>/lessons.md.
- Finish at the agreed quality/budget bar or report the remaining concrete gap at the iteration cap.

## Limits
- Preserve existing work.
- Own only the files assigned by the caller; no commit/push unless explicitly requested.
- Use three revisions and at most two critic passes per revision unless the caller supplies another cap.
- A concept is never implementation evidence. Passing topology checks or exhausting revisions does not establish visual acceptance.
- Do not invoke a paid image API or pretend a concept exists before receiving its actual path.
- Do not rewrite your own instructions automatically.

## Report
Return sources, exports, actual captures, metrics, and verification. Report the delta from the previous revision instead of repeating the modeling history.
