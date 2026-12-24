import { execFile, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { findProof, mergedHead, proofName, proofStep } from "../.github/workflows/ci-reuse.mjs";

const head = "a".repeat(40), tree = "b".repeat(40), repository = "vercel-labs/vgpu", repositoryId = 7;
const artifact = {
  name: proofName(tree), expired: false,
  workflow_run: { id: 1, head_sha: head, repository_id: repositoryId, head_repository_id: repositoryId },
};
const run = {
  path: ".github/workflows/ci.yml", event: "pull_request", status: "completed", conclusion: "success",
  head_sha: head, head_repository: { full_name: repository }, html_url: "https://github.com/run/1", run_attempt: 2,
};
const recorded = { name: proofStep, conclusion: "success" };
const gate = { name: "docker-gpu", conclusion: "success", steps: [{ name: "Require", conclusion: "success" }, recorded] };
const lane = { name: "gpu-checks (validation)", conclusion: "success", steps: [] };
const find = (artifacts: unknown[], source: object = run, jobs: Record<string, unknown[]> = { 2: [lane, gate] }) => findProof({
  repository, repositoryId, head, tree,
  api: async (path: string) => {
    if (path.startsWith("actions/artifacts?")) return { artifacts };
    const attempt = /^actions\/runs\/1\/attempts\/(\d+)\/jobs\?/.exec(path)?.[1];
    if (attempt) return { jobs: jobs[attempt] ?? [] };
    if (path === "actions/runs/1") return source;
    throw new Error(`Unexpected request ${path}`);
  },
});

describe("reusing the GPU checks of a merged pull request", () => {
  it("links the run that passed them in full on the same tree", async () => {
    expect(await find([artifact])).toBe(run.html_url);
    expect(await find([{ ...artifact, expired: true }, artifact])).toBe(run.html_url);
  });

  it.each([
    ["no record", []],
    ["an expired record", [{ ...artifact, expired: true }]],
    ["another tree", [{ ...artifact, name: proofName("c".repeat(40)) }]],
    ["another pull request head", [{ ...artifact, workflow_run: { ...artifact.workflow_run, head_sha: tree } }]],
    ["a fork", [{ ...artifact, workflow_run: { ...artifact.workflow_run, head_repository_id: 8 } }]],
    ["a record without a run", [{ ...artifact, workflow_run: null }]],
  ])("runs everything for %s", async (_, artifacts) => {
    expect(await find(artifacts)).toBeUndefined();
  });

  it.each([
    { path: ".github/workflows/other.yml" }, { event: "push" }, { event: "workflow_dispatch" },
    { status: "in_progress", conclusion: null }, { conclusion: "failure" }, { conclusion: "cancelled" },
    { head_sha: tree }, { head_repository: { full_name: "someone/vgpu" } }, { head_repository: null },
  ])("runs everything when the source run has %j", async (change) => {
    expect(await find([artifact], { ...run, ...change })).toBeUndefined();
  });

  it.each<[string, Record<string, unknown[]>]>([
    ["no docker-gpu job", { 2: [lane] }],
    ["a failed docker-gpu", { 2: [{ ...gate, conclusion: "failure" }] }],
    ["a skipped docker-gpu", { 2: [{ ...gate, conclusion: "skipped", steps: [] }] }],
    ["two docker-gpu jobs", { 2: [gate, gate] }],
    ["scoped checks, which skip the record", { 2: [{ ...gate, steps: [gate.steps[0], { ...recorded, conclusion: "skipped" }] }] }],
    ["a record uploaded by another job", { 2: [{ ...gate, steps: [] }, { ...lane, steps: [recorded] }] }],
    ["a record only an earlier attempt made", { 1: [gate], 2: [{ ...gate, steps: [{ ...recorded, conclusion: "skipped" }] }] }],
  ])("runs everything for %s", async (_, jobs) => {
    expect(await find([artifact], run, jobs)).toBeUndefined();
  });

  it("only takes the head of a two-parent merge", () => {
    expect(mergedHead("merge base head\n")).toBe("head");
    for (const revision of ["root", "squash base", "octopus base head extra"]) expect(mergedHead(revision)).toBeUndefined();
  });
});

describe("the lookup in CI", () => {
  const script = resolve(".github/workflows/ci-reuse.mjs");

  async function plan(event: string, respond: (path: string, merged: { head: string; tree: string }) => [number, object]) {
    const directory = mkdtempSync(join(tmpdir(), "ci-reuse-"));
    const git = (...args: string[]) => {
      const result = spawnSync("git", ["-c", "user.name=ci", "-c", "user.email=ci@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: directory, encoding: "utf8" });
      if (result.status !== 0) throw new Error(result.stderr);
      return result.stdout.trim();
    };
    git("init", "-q", "-b", "canary");
    git("commit", "-q", "--allow-empty", "-m", "base");
    git("checkout", "-q", "-b", "change");
    git("commit", "-q", "--allow-empty", "-m", "change");
    const merged = { head: git("rev-parse", "HEAD"), tree: git("rev-parse", "HEAD^{tree}") };
    git("checkout", "-q", "canary");
    git("merge", "-q", "--no-ff", "-m", "merge", "change");
    const requests: string[] = [];
    const server = createServer((request, response) => {
      requests.push(request.url!);
      const [status, body] = respond(request.url!, merged);
      response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    try {
      const { stdout, stderr } = await promisify(execFile)(process.execPath, [script], {
        cwd: directory,
        env: {
          ...process.env, GITHUB_EVENT_NAME: event, GITHUB_REPOSITORY: repository, GITHUB_REPOSITORY_ID: String(repositoryId),
          GITHUB_API_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, GITHUB_TOKEN: "token",
        },
      });
      return { output: stdout.trim().split("\n"), stderr, requests, tree: merged.tree };
    } finally {
      server.close();
      rmSync(directory, { recursive: true, force: true });
    }
  }
  const passed = (path: string, merged: { head: string; tree: string }): [number, object] => {
    if (path.includes("/attempts/2/jobs?")) return [200, { jobs: [lane, gate] }];
    if (path.endsWith("/actions/runs/1")) return [200, { ...run, head_sha: merged.head }];
    return [200, { artifacts: [{ ...artifact, name: proofName(merged.tree), workflow_run: { ...artifact.workflow_run, head_sha: merged.head } }] }];
  };

  it("reports the proof for a push", async () => {
    const { output, tree } = await plan("push", passed);
    expect(output).toEqual([`tree=${tree}`, `gpu-proof=${run.html_url}`]);
  });

  it("never looks for one on a pull request", async () => {
    const { output, requests, tree } = await plan("pull_request", passed);
    expect(output).toEqual([`tree=${tree}`]);
    expect(requests).toEqual([]);
  });

  it("runs everything, without failing, when GitHub does not answer", async () => {
    const { output, stderr, tree } = await plan("push", () => [503, {}]);
    expect(output).toEqual([`tree=${tree}`]);
    expect(stderr).toContain("::warning::");
  });
});

describe("the docker-gpu gate", () => {
  const workflow = readFileSync(".github/workflows/ci.yml", "utf8");
  const job = /\n  docker-gpu:\n([\s\S]*?)\n  [a-z-]+:\n/.exec(workflow)![1]!;
  const body = /\n        run: \|\n((?: {10}.*\n)+)/.exec(job)![1]!.replace(/^ {10}/gm, "");

  it.each([
    ["success", "", 0], ["success", "url", 0], ["skipped", "url", 0],
    ["skipped", "", 1], ["failure", "", 1], ["failure", "url", 1], ["cancelled", "url", 1], ["", "url", 1],
  ])("result %j with proof %j exits %i", (result, proof, status) => {
    const directory = mkdtempSync(join(tmpdir(), "docker-gpu-"));
    try {
      // GitHub runs `run` steps with `bash -e`.
      expect(spawnSync("bash", ["-e", "-c", body], {
        cwd: directory,
        env: { PATH: process.env.PATH, RESULT: result, GPU_PROOF: proof, GITHUB_STEP_SUMMARY: join(directory, "summary"), GITHUB_RUN_ID: "1" },
      }).status).toBe(status);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("records coverage only for a pull request that selected everything", () => {
    expect(job).toContain(`- name: ${proofStep}\n`);
    expect(job).toContain("needs: [release-migrations, gpu-checks]");
    expect(job).toContain("if: github.event_name == 'pull_request' && needs.release-migrations.outputs.previews == 'all'");
    expect(job).toContain("name: docker-gpu-full-${{ needs.release-migrations.outputs.tree }}");
    expect(proofName("${{ needs.release-migrations.outputs.tree }}")).toBe("docker-gpu-full-${{ needs.release-migrations.outputs.tree }}");
  });
});
