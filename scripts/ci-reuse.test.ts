import { execFile, execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { findProof, proofSubject, proofType } from "../.github/workflows/ci-reuse.mjs";

const tree = "a".repeat(40), otherTree = "b".repeat(40), merge = "1".repeat(40), otherMerge = "2".repeat(40);
const link = "https://github.com/vercel-labs/vgpu/actions/runs/1/attempts/2";
const certificate = { sourceRepositoryDigest: merge, buildSignerDigest: merge, runInvocationURI: link };
const trees: Record<string, string> = { [merge]: tree, [otherMerge]: otherTree };
const treeOf = async (commit: string) => trees[commit];
const read = (path: string) => readFileSync(path, "utf8");

function inTemporaryDirectory<T>(use: (directory: string) => T): T {
  const directory = mkdtempSync(join(tmpdir(), "ci-reuse-"));
  const clean = () => rmSync(directory, { recursive: true, force: true });
  try {
    const result = use(directory);
    if (result instanceof Promise) return result.finally(clean) as T;
    clean();
    return result;
  } catch (error) {
    clean();
    throw error;
  }
}

describe("reusing the GPU checks of a merged pull request", () => {
  // The same head can be tested against another base, whose ci.yml signs whatever it wants.
  const forged = { ...certificate, sourceRepositoryDigest: otherMerge, buildSignerDigest: otherMerge };

  it("links the run that tested and signed this exact tree", async () => {
    expect(await findProof({ tree, treeOf, certificates: [certificate] })).toBe(link);
    expect(await findProof({ tree, treeOf, certificates: [forged, certificate] })).toBe(link);
  });

  it.each([
    ["no certificate", []],
    ["a workflow that ran from another tree", [forged]],
    ["a signing workflow from another commit", [{ ...certificate, buildSignerDigest: otherMerge }]],
    ["a source commit that did not sign", [{ ...certificate, sourceRepositoryDigest: otherMerge }]],
    ["a certificate without commits", [{ runInvocationURI: link }]],
    ["an unknown commit", [{ ...certificate, sourceRepositoryDigest: "3", buildSignerDigest: "3" }]],
  ])("runs everything for %s", async (_, certificates) => {
    expect(await findProof({ tree, treeOf, certificates })).toBeUndefined();
  });
});

describe("the lookup in CI", () => {
  const script = resolve(".github/workflows/ci-reuse.mjs");

  function plan(event: string, options: { gh?: string; status?: number; tested?: string } = {}) {
    return inTemporaryDirectory(async (directory) => {
      const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=ci", "-c", "user.email=ci@example.com",
        "-c", "commit.gpgsign=false", ...args], { cwd: directory, encoding: "utf8" }).trim();
      git("init", "-q");
      writeFileSync(join(directory, "file"), "pushed");
      git("add", "file");
      git("commit", "-q", "-m", "merge");
      const pushed = git("rev-parse", "HEAD^{tree}");

      // Stand in for `gh attestation verify`, and keep what it was asked to verify.
      const bin = join(directory, "bin"), calls = join(directory, "calls.json");
      mkdirSync(bin);
      writeFileSync(join(bin, "gh"), `#!${process.execPath}
        const fs = require("node:fs"), args = process.argv.slice(2);
        fs.writeFileSync(${JSON.stringify(calls)}, JSON.stringify({ args, subject: fs.readFileSync(args[2], "utf8") }));
        ${options.gh ?? `console.log(${JSON.stringify(JSON.stringify([{ verificationResult: { signature: { certificate } } }]))});`}`);
      chmodSync(join(bin, "gh"), 0o755);

      const requests: string[] = [];
      const server = createServer((request, response) => {
        requests.push(request.url!);
        response.writeHead(options.status ?? 200, { "content-type": "application/json" })
          .end(JSON.stringify({ tree: { sha: options.tested ?? pushed } }));
      });
      await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
      try {
        const { stdout, stderr } = await promisify(execFile)(process.execPath, [script], {
          cwd: directory,
          env: {
            ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, GITHUB_EVENT_NAME: event, GH_TOKEN: "token",
            GITHUB_REPOSITORY: "vercel-labs/vgpu", GITHUB_API_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
          },
        });
        const call = requests.length || options.gh ? JSON.parse(read(calls)) as { args: string[]; subject: string } : undefined;
        return { output: stdout.trim().split("\n"), stderr, requests, call, pushed };
      } finally {
        server.close();
      }
    });
  }

  it("reports a verified run of the pushed tree", async () => {
    const { output, requests, call, pushed } = await plan("push");
    expect(output).toEqual([`tree=${pushed}`, `gpu-proof=${link}`]);
    expect(requests).toEqual([`/repos/vercel-labs/vgpu/git/commits/${merge}`]);
    expect(call!.subject).toBe(proofSubject(pushed));
    expect(call!.args.slice(0, 2)).toEqual(["attestation", "verify"]);
    expect(call!.args.join(" ")).toContain(`--repo vercel-labs/vgpu --signer-workflow vercel-labs/vgpu/.github/workflows/ci.yml --predicate-type ${proofType} --deny-self-hosted-runners`);
  });

  it("does not look on a pull request", async () => {
    const { output, requests, call, pushed } = await plan("pull_request");
    expect(output).toEqual([`tree=${pushed}`]);
    expect(requests).toEqual([]);
    expect(call).toBeUndefined();
  });

  it.each([
    ["nothing was signed", { gh: `console.error("no attestations found"); process.exit(1);` }, "no attestations found"],
    ["the answer is unreadable", { gh: `console.log("not json");` }, "JSON"],
    ["another tree was tested", { tested: otherTree }, "comes from other code"],
    ["GitHub does not answer", { status: 503 }, "HTTP 503"],
  ])("runs everything, without failing, when %s", async (_, options, reason) => {
    const { output, stderr, pushed } = await plan("push", options);
    expect(output).toEqual([`tree=${pushed}`]);
    expect(stderr).toContain("Running every GPU check: ");
    expect(stderr).toContain(reason);
  });
});

describe("the docker-gpu gate", () => {
  const job = /\n  docker-gpu:\n([\s\S]*?)\n  [a-z-]+:\n/.exec(read(".github/workflows/ci.yml"))![1]!;
  const body = /\n        run: \|\n((?: {10}.*\n)+)/.exec(job)![1]!.replace(/^ {10}/gm, "");
  // GitHub runs `run` steps with `bash -e`.
  const gate = (directory: string, result: string, proof: string) => spawnSync("bash", ["-e", "-c", body], {
    cwd: directory,
    env: { PATH: process.env.PATH, RESULT: result, GPU_PROOF: proof, TREE: tree, GITHUB_STEP_SUMMARY: join(directory, "summary") },
  }).status;

  it.each([
    ["success", "", 0], ["success", link, 0], ["skipped", link, 0],
    ["skipped", "", 1], ["failure", "", 1], ["failure", link, 1], ["cancelled", link, 1], ["", link, 1],
  ])("result %j with proof %j exits %i", (result, proof, status) => {
    inTemporaryDirectory((directory) => expect(gate(directory, result, proof)).toBe(status));
  });

  it("signs what the lookup verifies", () => {
    inTemporaryDirectory((directory) => {
      expect(gate(directory, "success", "")).toBe(0);
      expect(read(join(directory, "docker-gpu-full.txt"))).toBe(proofSubject(tree));
    });
    expect(job).toContain("subject-path: docker-gpu-full.txt\n");
    expect(job).toContain(`predicate-type: ${proofType}\n`);
  });

  it("signs only a pull request that selected everything, and runs no repository code", () => {
    expect(job).toContain("if: github.event_name == 'pull_request' && needs.release-migrations.outputs.previews == 'all'\n");
    expect(job).toContain("needs: [release-migrations, gpu-checks]\n");
    expect(job.match(/uses: .+/g)).toEqual([expect.stringMatching(/^uses: actions\/attest@[0-9a-f]{40} # v/)]);
    expect(job.match(/\n        run: /g)).toHaveLength(1);
  });

  it("is the only CI job that can sign", () => {
    expect(read(".github/workflows/ci.yml").match(/(id-token|attestations): write/g)).toEqual(["id-token: write", "attestations: write"]);
  });
});
