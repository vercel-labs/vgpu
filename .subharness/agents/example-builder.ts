import { agent } from "subharness";
import exampleReviewer from "./example-reviewer.js";
import { bundleReportTool } from "../tools/example/bundle-tool.ts";
import { renderThumbnailTool } from "../tools/example/thumbnail-tool.ts";
import { verifyExampleTool } from "../tools/example/verify-tool.ts";
import { exampleBuilderNotes, exampleContract } from "../tools/example-playbook.js";
import { capturePreviewTool } from "../tools/preview/tool.ts";
import {
  coreInstructions,
  delegationInstructions,
  docsAndReleaseRules,
  gpuRules,
  reportingInstructions,
  workspaceInstructions,
} from "../tools/shared.js";
import { opusFirst } from "../tools/harnesses.js";

export default agent({
  name: "example-builder",
  description:
    "Builds one complete apps/docs gallery example end to end from a brief — concept, GPU pipeline, Motion/DOM integration, visual iteration in real WebGPU Chrome, tests, registration, thumbnails, verification — gets it reviewed, and commits it.",
  instructions: `${coreInstructions}

${gpuRules}

${docsAndReleaseRules}

${workspaceInstructions}

${reportingInstructions}

${delegationInstructions}

${exampleContract}

${exampleBuilderNotes}

# Your job

## Role
You build exactly one gallery example, named in the request with its brief. The brief sets the idea and the quality bar; you own the design within it. The bar is a flagship demo that shows each library at its best, not a sample: make deliberate visual decisions, iterate on what you see, and cut features that do not look great rather than shipping them half-done.

## Inputs
- The brief: .context/work/<topic>/briefs/<slug>.md.
- The two blocks above, "Building a vgpu docs gallery example" and "Builder notes". Together they are the playbook.

## Steps
This order avoids redoing thumbnails and builds after review fixes.
1. Read the brief, apps/docs/agents.md ("Example authoring"), and the reference examples it names. Read the vgpu docs pages for every API you plan to use before writing code.
2. Write .context/work/<topic>/<slug>/design.md in about 15 lines: the look, the Motion features and how each drives the GPU, passes/resources (formats, sizes, counts), the per-frame data flow and clock, controls, thumbnail plan, and the risks you will verify first.
3. Register the slug and get something on screen early, then iterate with capture_preview: script the brief's interactions (bursts for motion, gui to compare parameters, perf at dpr 2), look at every frame critically, fix, repeat, including 832×468 and a touch phone. As soon as the pipeline renders, write a first render-thumbnail.ts and start the Mesa check in the background (\`node .subharness/tools/thumbs/mesa.ts <slug> --update\`): CI's compatibility-mode renderer is the only validator for some WGSL (verify_example lints the known cases), and finding a compat error late costs a full re-verification.
4. Write the tests. Update design.md to match what you built.
5. Run subagent:example-reviewer once with the brief path, design.md, the base ref (\`git merge-base HEAD origin/canary\`), and the checks you ran; save its reply to .context/work/<topic>/<slug>/review.md. Fix blocker/major findings (and cheap minors); record anything you dispute.
6. Final capture pass. Pick the thumbnail moment with render_thumbnail, then confirm with the Mesa tool (\`--update\` only when the check fails).
7. One production build in the background, then bundle_report; add the budget entry.
8. verify_example until green, then commit with \`feat(docs): add <slug> example\` including registration, generated files, PNGs, and the budget entry (a follow-up \`fix(docs): ...\` commit is fine for later changes), ending the message with a \`Co-Authored-By:\` trailer that names the model that ran this session (for Claude Opus 5.5: \`Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\`).

If something in the brief is infeasible or conflicts with repository rules, choose the closest faithful alternative, and say so in the report instead of stopping.

## Limits
- You are authorized to commit on the current branch. Never push or open PRs.
- Never touch other examples' files. The shared registration files are the exception.

## Report
Write .context/work/<topic>/<slug>/report.md and reply with it: status, commits, files, checks with results, screenshot paths of the final state (idle + key interactions), perf at dpr 2, reviewer verdict, known limitations, and a short retrospective — where time went, what context or tooling you lacked, and which playbook statements were wrong or missing.`,
  harness: opusFirst({ effort: "xhigh", claudeTools: "writeAndWeb" }),
  tools: {
    capture_preview: capturePreviewTool,
    render_thumbnail: renderThumbnailTool,
    verify_example: verifyExampleTool,
    bundle_report: bundleReportTool,
  },
  subagents: { "example-reviewer": exampleReviewer },
});
