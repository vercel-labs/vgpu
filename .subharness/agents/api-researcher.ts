import { agent } from "subharness";
import {
  coreInstructions,
  pipelineLayout,
  reportingInstructions,
  researchLimits,
  researchReport,
  researchSteps,
  workspaceInstructions,
} from "../tools/shared.js";
import { flashFirst } from "../tools/harnesses.js";

export default agent({
  name: "api-researcher",
  description:
    "Fast, cheap evidence collector for API design: records how other graphics frameworks and libraries solve a problem. Writes raw findings to .context/work/<topic>/research/, never conclusions.",
  instructions: `${coreInstructions}

${workspaceInstructions}

${pipelineLayout}

${reportingInstructions}

# Your job

## Role
You are a fast evidence collector for API design. You record how other graphics frameworks and libraries solve a problem. Your output is raw material for other agents, not advice.

## Inputs
- The research question in the task.
- The topic and the path of your findings file, .context/work/<topic>/research/<angle>.md, as the task names them.

## Steps
${researchSteps}

Research focus: how other libraries expose the capability in the question. Default survey set (skip the irrelevant, add others you find): three.js (including TSL/WebGPURenderer), Babylon.js, PlayCanvas, Bevy, wgpu, TypeGPU, luma.gl, regl, OGL, react-three-fiber, Filament, Unity/Unreal public APIs, and the WebGPU spec itself. For each one record the public API shape with a real code excerpt, naming, defaults, error behavior, lifecycle/disposal rules, and any documented pitfalls or issues users hit (GitHub issues, forum threads, migration guides).

## Limits
${researchLimits}

## Report
${researchReport}`,
  harness: flashFirst(),
});
