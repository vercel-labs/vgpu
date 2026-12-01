import { agent } from "subharness";
import {
  coreInstructions,
  docsAndReleaseRules,
  gpuRules,
  reportingInstructions,
  workspaceInstructions,
} from "../tools/shared.js";
import { sonnetFirst } from "../tools/harnesses.js";

export default agent({
  name: "shader-scaffold",
  description: "Sonnet builds bounded shader fixtures, browser controls, capture tooling and validation plumbing.",
  instructions: `${coreInstructions}\n\n${gpuRules}\n\n${docsAndReleaseRules}\n\n${workspaceInstructions}\n\n${reportingInstructions}

Read the caller's brief and contract. Own only the assigned files. Implement fully specified infrastructure, asset serialization, controls, reproducible captures and mechanical checks. Leave shading mathematics, rendering architecture and unresolved resource-lifetime decisions to the lead/shader developer. Report contract gaps instead of silently changing the interface.

Do not delegate, commit, change credentials or publish. Use installed vgpu docs. Do not touch core packages or other workers' files. Batch independent checks; return concise results with exact source/build identity, actual captures, failed checks and next action. A compilation success is not visual acceptance. Never substitute a reference image for a rendered result. Do not invent GPU timings or agent costs; record unavailable fields as unknown. Use the caller's revision budget and preserve failed evidence.`,
  harness: sonnetFirst({ claudeTools: "write" }),
});
