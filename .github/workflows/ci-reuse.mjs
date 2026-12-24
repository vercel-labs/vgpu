// After a merge, find the pull request run that already passed every GPU check on this exact code.
// Any doubt means no proof, and the push runs the checks itself. Keep this file beside ci.yml.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// `docker-gpu` signs this text only after a pull request passed the unscoped GPU checks.
export const proofSubject = (tree) => `docker-gpu-full ${tree}\n`;
export const proofType = "https://vgpu.sh/attestations/docker-gpu-full/v1";

// The text alone proves nothing: a branch with another ci.yml can sign it too. GitHub puts the commit
// that the workflow ran from in the certificate. For a pull request, that is the tested merge. Its
// tree has to be this one, so the checks and the workflow that signed are the ones being pushed.
export async function findProof({ tree, certificates, treeOf }) {
  for (const { sourceRepositoryDigest: source, buildSignerDigest: signer, runInvocationURI } of certificates) {
    if (source && signer === source && await treeOf(source) === tree) return runInvocationURI;
  }
  return undefined;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { GITHUB_EVENT_NAME: event, GITHUB_REPOSITORY: repository, GH_TOKEN: token,
    GITHUB_API_URL: url = "https://api.github.com" } = process.env;
  const tree = execFileSync("git", ["rev-parse", "HEAD^{tree}"], { encoding: "utf8" }).trim();
  console.log(`tree=${tree}`);
  if (event === "push") {
    try {
      const subject = join(mkdtempSync(join(tmpdir(), "docker-gpu-")), "docker-gpu-full.txt");
      writeFileSync(subject, proofSubject(tree));
      const verified = execFileSync("gh", ["attestation", "verify", subject, "--repo", repository,
        "--signer-workflow", `${repository}/.github/workflows/ci.yml`, "--predicate-type", proofType,
        "--deny-self-hosted-runners", "--limit", "100", "--format", "json"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 32 * 1024 * 1024, timeout: 60_000 });
      const proof = await findProof({
        tree,
        certificates: JSON.parse(verified).map((entry) => entry.verificationResult.signature.certificate),
        async treeOf(commit) {
          const response = await fetch(`${url}/repos/${repository}/git/commits/${commit}`, {
            headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28" },
            signal: AbortSignal.timeout(20_000),
          });
          if (!response.ok) throw new Error(`Reading commit ${commit}: HTTP ${response.status}`);
          return (await response.json()).tree.sha;
        },
      });
      if (!proof) throw new Error("Every signed record comes from other code.");
      console.log(`gpu-proof=${proof}`);
    } catch (error) {
      // No record is normal: the pull request was scoped. An outage only costs a full run too.
      console.warn(`Running every GPU check: ${error.stderr?.trim() || error.message}`);
    }
  }
}
