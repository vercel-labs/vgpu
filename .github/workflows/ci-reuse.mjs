// After a merge, find the pull request run that already passed every GPU check on this exact code.
// Any doubt means no proof, and the push runs the checks itself. Keep this file beside ci.yml.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const WORKFLOW_PATH = ".github/workflows/ci.yml";

// `docker-gpu` uploads this artifact only after a pull request passed the unscoped GPU checks.
// A Git tree ID covers every tracked file, this workflow included.
export const proofName = (tree) => `docker-gpu-full-${tree}`;
export const proofStep = "Record that this pull request passed every GPU check";

// Only a merge commit names the pull request head it brought in, as its second parent.
export function mergedHead(revision) {
  const [, base, head, extra] = revision.trim().split(" ");
  return base && head && !extra ? head : undefined;
}

export async function findProof({ api, repository, repositoryId, head, tree }) {
  const { artifacts } = await api(`actions/artifacts?per_page=100&name=${proofName(tree)}`);
  for (const { expired, name, workflow_run: source } of artifacts) {
    if (expired || name !== proofName(tree) || source?.head_sha !== head) continue;
    // A fork can upload any artifact name from its own copy of the workflow.
    if (source.head_repository_id !== repositoryId) continue;
    const run = await api(`actions/runs/${source.id}`);
    if (run.path !== WORKFLOW_PATH || run.event !== "pull_request" || run.head_sha !== head ||
        run.head_repository?.full_name !== repository || run.conclusion !== "success") continue;
    // The artifact says which tree was tested, but any job could upload one and it outlives a rerun.
    // `docker-gpu` needs every GPU job, so its own step in the attempt that succeeded says they all ran.
    const { jobs } = await api(`actions/runs/${source.id}/attempts/${run.run_attempt}/jobs?per_page=100`);
    const gates = jobs.filter((job) => job.name === "docker-gpu");
    if (gates.length === 1 && gates[0].conclusion === "success" &&
        gates[0].steps.some((step) => step.name === proofStep && step.conclusion === "success")) return run.html_url;
  }
  return undefined;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { GITHUB_EVENT_NAME: event, GITHUB_REPOSITORY: repository, GITHUB_REPOSITORY_ID: id,
    GITHUB_API_URL: url = "https://api.github.com", GITHUB_TOKEN: token } = process.env;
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
      const proof = await findProof({ api, repository, repositoryId: Number(id), head, tree });
      if (proof) console.log(`gpu-proof=${proof}`);
      console.warn(proof ? `GPU checks already passed on tree ${tree}: ${proof}` : `No full GPU run found for tree ${tree}; running every GPU check.`);
    } catch (error) {
      // An API outage costs a full run. It must never fail or skip a required check.
      console.warn(`::warning::Could not look for an earlier GPU run (${error.message}); running every GPU check.`);
    }
  }
}
