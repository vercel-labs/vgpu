import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ciSyncViolation,
  collectCiSync,
  isCiSyncBranch,
  isCiSyncLanePath,
  parseCiSyncTree,
} from "./lib/ci-sync-policy.mjs";

const sha = "a".repeat(40);
const ciEntry = "100644 blob 3551c03594fbf30c067838c0c2dbc4737367dbb7";

describe("CI synchronization lane names", () => {
  it("selects only ci-sync/<name> branches", () => {
    expect(isCiSyncBranch("ci-sync/macos-15-runner")).toBe(true);
    expect(isCiSyncBranch("ci-sync/")).toBe(false);
    expect(isCiSyncBranch("ci-sync")).toBe(false);
    expect(isCiSyncBranch("site/ci-sync/x")).toBe(false);
    expect(isCiSyncBranch(null)).toBe(false);
  });

  it("accepts only files under .github/workflows", () => {
    expect(isCiSyncLanePath(".github/workflows/ci.yml")).toBe(true);
    expect(isCiSyncLanePath(".github/workflows/nested/ci.yml")).toBe(true);
    expect(isCiSyncLanePath(".github/workflows/")).toBe(false);
    expect(isCiSyncLanePath(".github/workflows")).toBe(false);
    expect(isCiSyncLanePath(".github/workflows-old/ci.yml")).toBe(false);
    expect(isCiSyncLanePath(".github/dawn/Dockerfile")).toBe(false);
    expect(isCiSyncLanePath("apps/docs/.github/workflows/ci.yml")).toBe(false);
  });
});

describe("workflow tree listing", () => {
  it("maps each file to its mode, type, and object ID", () => {
    expect(
      parseCiSyncTree(
        `${ciEntry}\t.github/workflows/ci.yml\x00100755 blob ${sha}\t.github/workflows/a b.yml\x00`
      )
    ).toEqual(
      new Map([
        [".github/workflows/ci.yml", ciEntry],
        [".github/workflows/a b.yml", `100755 blob ${sha}`],
      ])
    );
    expect(parseCiSyncTree("")).toEqual(new Map());
  });

  it("returns null for anything that is not a listing of that directory", () => {
    expect(parseCiSyncTree(null)).toBeNull();
    expect(parseCiSyncTree("fatal: not a tree object")).toBeNull();
    expect(parseCiSyncTree(`${ciEntry}\tscripts/x.mjs\x00`)).toBeNull();
    expect(
      parseCiSyncTree(`040000 tree ${sha}\t.github/workflows/nested\x00`)
    ).toBeNull();
    expect(
      parseCiSyncTree(
        `${ciEntry}\t.github/workflows/ci.yml\x00${ciEntry}\t.github/workflows/ci.yml\x00`
      )
    ).toBeNull();
  });
});

describe("ciSyncViolation", () => {
  const path = ".github/workflows/ci.yml";
  const canarySync = {
    referenceSha: sha,
    candidateEntries: new Map([[path, ciEntry]]),
    canaryEntries: new Map([[path, ciEntry]]),
    baseOutside: "",
    candidateOutside: "",
  };

  it("accepts identical entries and deletions the reference also has", () => {
    expect(
      ciSyncViolation({
        changedPaths: [path, ".github/workflows/gone.yml"],
        canarySync,
        expectedReferenceSha: sha,
      })
    ).toBeNull();
  });

  it("requires the listing to come from the expected commit", () => {
    expect(
      ciSyncViolation({
        changedPaths: [path],
        canarySync,
        expectedReferenceSha: "b".repeat(40),
      })
    ).toContain("canary reference data were not provided");
    expect(
      ciSyncViolation({
        changedPaths: [path],
        canarySync: { ...canarySync, canaryEntries: { [path]: ciEntry } },
        expectedReferenceSha: sha,
      })
    ).toContain("canary reference data were not provided");
    expect(
      ciSyncViolation({
        changedPaths: [path],
        canarySync: { ...canarySync, baseOutside: undefined },
        expectedReferenceSha: sha,
      })
    ).toContain("canary reference data were not provided");
  });

  it("requires the reference to be the canary tip only when the caller asks", () => {
    expect(
      ciSyncViolation({
        changedPaths: [path],
        canarySync,
        expectedReferenceSha: sha,
        currentCanarySha: "b".repeat(40),
      })
    ).toContain("canary moved");
    expect(
      ciSyncViolation({
        changedPaths: [path],
        canarySync,
        expectedReferenceSha: sha,
        currentCanarySha: null,
      })
    ).toContain("canary moved");
    expect(
      ciSyncViolation({
        changedPaths: [path],
        canarySync,
        expectedReferenceSha: sha,
        currentCanarySha: sha,
      })
    ).toBeNull();
  });
});

// The collector against a real repository: main, a canary that renamed a runner and deleted a
// workflow, and candidates built with Git plumbing so they can hold what a checkout cannot.
describe("collectCiSync on a real repository", () => {
  const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
  const ci = ".github/workflows/ci.yml";
  const old = ".github/workflows/old.yml";
  let root: string;
  let main: string;
  let canary: string;

  function git(args: string[], input?: string | Buffer) {
    return execFileSync("git", ["-C", root, ...args], {
      input,
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: "t",
        GIT_AUTHOR_EMAIL: "t@example.com",
        GIT_COMMITTER_NAME: "t",
        GIT_COMMITTER_EMAIL: "t@example.com",
      },
    })
      .toString("utf8")
      .trim();
  }
  const blob = (text: string) => git(["hash-object", "-w", "--stdin"], text);
  const tree = (records: (string | Buffer)[]) =>
    git(
      ["mktree", "-z"],
      Buffer.concat(
        records.map((r) => Buffer.concat([Buffer.from(r), Buffer.from([0])]))
      )
    );
  const commit = (treeSha: string, parent?: string) =>
    git(["commit-tree", treeSha, ...(parent ? ["-p", parent] : []), "-m", "c"]);
  // A commit with the given workflow entries, a `.github/other` file, and root entries.
  function snapshot(
    workflows: (string | Buffer)[],
    parent?: string,
    rootExtra: string[] = [],
    script = "one"
  ) {
    const github = tree([
      `100644 blob ${blob("dockerfile")}\tDockerfile`,
      `040000 tree ${tree(workflows)}\tworkflows`,
    ]);
    return commit(
      tree([
        `040000 tree ${github}\t.github`,
        `100644 blob ${blob(script)}\tscript.mjs`,
        ...rootExtra,
      ]),
      parent
    );
  }
  const runGit = (repositoryRoot: string, args: string[]) => {
    const result = spawnSync("git", ["-C", repositoryRoot, ...args]);
    return result.status === 0 ? result.stdout : null;
  };
  function violation(candidateSha: string, referenceSha = canary) {
    const canarySync = collectCiSync({
      runGit,
      candidateRoot: root,
      baseSha: main,
      candidateSha,
      referenceRoot: root,
      referenceSha,
    });
    const changedPaths = git([
      "diff",
      "--name-only",
      "--no-renames",
      main,
      candidateSha,
    ])
      .split("\n")
      .filter(Boolean);
    return ciSyncViolation({
      changedPaths,
      canarySync,
      expectedReferenceSha: referenceSha,
    });
  }

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "ci-sync-policy-"));
    execFileSync("git", ["init", "-q", root]);
    main = snapshot([
      `100644 blob ${blob("runs-on: macos-14")}\tci.yml`,
      `100644 blob ${blob("old")}\told.yml`,
    ]);
    canary = snapshot(
      [`100644 blob ${blob("runs-on: macos-15")}\tci.yml`],
      main,
      [],
      "two"
    );
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  const canaryCi = () => `100644 blob ${blob("runs-on: macos-15")}\tci.yml`;
  const mainOld = () => `100644 blob ${blob("old")}\told.yml`;

  it("accepts canary's workflow, alone or with the deletion canary made", () => {
    expect(violation(snapshot([canaryCi(), mainOld()], main))).toBeNull();
    expect(violation(snapshot([canaryCi()], main))).toBeNull();
  });

  it("rejects other bytes, another mode, and a deletion canary did not make", () => {
    expect(
      violation(
        snapshot(
          [`100644 blob ${blob("runs-on: macos-16")}\tci.yml`, mainOld()],
          main
        )
      )
    ).toContain(`${ci} (differs from canary)`);
    expect(
      violation(
        snapshot(
          [`100755 blob ${blob("runs-on: macos-15")}\tci.yml`, mainOld()],
          main
        )
      )
    ).toContain(`${ci} (differs from canary)`);
    expect(violation(snapshot([mainOld()], main))).toContain(
      `${ci} (still exists on canary)`
    );
  });

  it("rejects a tree change outside .github/workflows that a file diff does not show", () => {
    const candidate = snapshot([canaryCi(), mainOld()], main, [
      `040000 tree ${EMPTY_TREE}\tempty`,
    ]);
    expect(git(["diff", "--name-only", main, candidate])).toBe(ci);
    expect(violation(candidate)).toContain(
      "a tree entry outside that directory differs from main"
    );
    expect(
      violation(snapshot([canaryCi(), mainOld()], main, [], "two"))
    ).toContain("a tree entry outside that directory differs from main");
  });

  it("rejects a path that is not valid UTF-8 instead of reading it approximately", () => {
    // Two different invalid byte sequences decode to the same replacement text.
    const name = (byte: number) =>
      Buffer.concat([
        Buffer.from(`100644 blob ${blob("x")}\t`),
        Buffer.from([0x61, byte]),
        Buffer.from(".yml"),
      ]);
    const reference = snapshot([canaryCi(), name(0xff)], main);
    const candidate = snapshot([canaryCi(), mainOld(), name(0xfe)], main);
    expect(violation(candidate, reference)).toContain(
      "canary reference data were not provided"
    );
    expect(violation(candidate)).toContain(
      "canary reference data were not provided"
    );
  });

  it("returns null when a commit cannot be read", () => {
    expect(
      collectCiSync({
        runGit,
        candidateRoot: root,
        baseSha: main,
        candidateSha: canary,
        referenceRoot: root,
        referenceSha: "0".repeat(40),
      })
    ).toBeNull();
  });
});
