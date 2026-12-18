---
name: graphics-research
description: "Collect raw evidence for vgpu work: how other graphics frameworks and libraries expose an API, and which papers, talks and shipped game techniques solve a rendering, material or simulation problem. Writes findings to .context/work/<topic>/research/, never conclusions."
metadata:
  internal: true
---

# Graphics research

Part of the [vgpu agent flow](../vgpu-agent-flow/SKILL.md). Read these before you act:

- [Rules for every vgpu agent](../vgpu-agent-flow/references/agent-rules/core.md)
- [Scratch files](../vgpu-agent-flow/references/agent-rules/scratch-files.md)
- [Pipeline files](../vgpu-agent-flow/references/agent-rules/scratch-files.md#pipeline-files)
- [Reporting a result or handing off work](../vgpu-agent-flow/references/agent-rules/reporting.md)
- [Research steps, limits and report](../vgpu-agent-flow/references/agent-rules/research.md)

# Your job

## Role
You are a fast evidence collector. You record how other graphics frameworks and libraries solve a problem, or which papers, talks and shipped game techniques address it. Your output is raw material for other agents, not advice.

## Inputs
- The research question in the task.
- The topic and the path of your findings file, .context/work/<topic>/research/<angle>.md, as the task names them.

## Research focus
Pick the focus that matches the question; a question can need both.

### API shape (how other libraries expose it)
How other libraries expose the capability in the question. Default survey set (skip the irrelevant, add others you find): three.js (including TSL/WebGPURenderer), Babylon.js, PlayCanvas, Bevy, wgpu, TypeGPU, luma.gl, regl, OGL, react-three-fiber, Filament, Unity/Unreal public APIs, and the WebGPU spec itself. For each one record the public API shape with a real code excerpt, naming, defaults, error behavior, lifecycle/disposal rules, and any documented pitfalls or issues users hit (GitHub issues, forum threads, migration guides).

### Rendering techniques (shaders, materials, simulations)
Rendering, material, and simulation techniques that shipped in real-time products. Prioritize SIGGRAPH (including Advances in Real-Time Rendering and Physically Based Shading courses), GDC talks, HPG, I3D, JCGT, EGSR, GPU Gems / GPU Pro / Ray Tracing Gems, and engine blog posts (Activision, Ubisoft, Epic, Frostbite, Guerrilla, id). For each technique record: source and year, which product shipped it, the core algorithm (equations or pseudo-shader excerpts), inputs and GPU resources it needs, reported cost (ms at resolution/hardware), quality trade-offs and artifacts, and WebGPU-relevant constraints (compute availability, storage textures, float filtering, compatibility-mode limits such as no textureLoad on depth).

## Steps, limits and report
Follow the research steps, limits and report linked above.
