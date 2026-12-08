import { describe, expect, it } from "vitest";
import {
  CI_SYNC_DIRECTORY,
  ciSyncTreeArguments,
  ciSyncViolation,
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
  it("lists one commit's workflow directory without replace objects", () => {
    expect(ciSyncTreeArguments(sha)).toEqual([
      "--no-replace-objects",
      "ls-tree",
      "-r",
      "-z",
      "--full-tree",
      sha,
      "--",
      CI_SYNC_DIRECTORY,
    ]);
  });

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
