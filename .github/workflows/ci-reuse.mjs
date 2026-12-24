// After a merge, find the pull request run that already passed every GPU check on this exact code.
// Any doubt means no proof, and the push runs the checks itself. Keep this file beside ci.yml.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

// `docker-gpu` runs a step with this name only after a pull request passed the unscoped GPU checks.
// A Git tree ID covers every tracked file, the workflow included.
export const proofStep = (tree) => `Record full GPU coverage of tree ${tree}`;

// Only a merge commit names the pull request head it brought in, as its second parent.
export function mergedHead(revision) {
  const [, base, head, extra] = revision.trim().split(" ");
  return base && head && !extra ? head : undefined;
}

export async function findProof({ api, repository, head, tree }) {
  const { workflow_runs: runs } = await api(`actions/workflows/ci.yml/runs?event=pull_request&status=success&head_sha=${head}&per_page=100`);
  for (const run of runs) {
    // A fork runs its own copy of the workflow, so its steps prove nothing.
    if (run.event !== "pull_request" || run.conclusion !== "success" || run.head_sha !== head ||
        run.head_repository?.full_name !== repository) continue;
    // Read the attempt that succeeded. `docker-gpu` needs every GPU job, and its step names the tree
    // they ran on: `head_sha` is the pull request head, not the merge that was tested.
    const { jobs } = await api(`actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100`);
    const gates = jobs.filter((job) => job.name === "docker-gpu");
    if (gates.length === 1 && gates[0].conclusion === "success" &&
        gates[0].steps.some((step) => step.name === proofStep(tree) && step.conclusion === "success")) return run.html_url;
  }
  return undefined;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { GITHUB_EVENT_NAME: event, GITHUB_REPOSITORY: repository, GITHUB_TOKEN: token,
    GITHUB_API_URL: url = "https://api.github.com" } = process.env;
  const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
  const tree = git("rev-parse", "HEAD^{tree}");
  console.log(`tree=${tree}`);
  const head = event === "push" ? mergedHead(git("rev-list", "--parents", "-1", "HEAD")) : undefined;
  if (head) {
    const api = async (path) => {
      const response = await fetch(`${url}/repos/${repository}/${path}`, {
        headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28" },
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) throw new Error(`GET ${path}: HTTP ${response.status}`);
      return response.json();
    };
    try {
      const proof = await findProof({ api, repository, head, tree });
      if (proof) console.log(`gpu-proof=${proof}`);
      console.warn(proof ? `GPU checks already passed on tree ${tree}: ${proof}` : `No full GPU run found for tree ${tree}; running every GPU check.`);
    } catch (error) {
      // An API outage costs a full run. It must never fail or skip a required check.
      console.warn(`::warning::Could not look for an earlier GPU run (${error.message}); running every GPU check.`);
    }
  }
}
