import { describe, expect, it } from "vitest";
import {
  headLockfile,
  lockfileChange,
  lockfileChangedPaths,
} from "./fixtures/site-lockfile.mjs";
import {
  BOOTSTRAP_MAIN_SHA,
  MainPrPolicyError,
  PRODUCTION_AUTHORIZATION_CONTEXT,
  STABLE_NPM_AUDIT_CONTEXT,
  evaluateMainPrPolicy,
  promotionVersionFromBranch,
  validateReleasePackageVersions,
} from "./lib/main-pr-policy.mjs";

const baseInput = {
  repository: "vercel-labs/vgpu",
  headRepository: "vercel-labs/vgpu",
  baseRef: "main",
  baseSha: "a".repeat(40),
  currentBaseSha: "a".repeat(40),
  baseProductionStatus: {
    state: "success",
    targetUrl: "https://github.com/vercel-labs/vgpu/actions/runs/1",
    creator: "github-actions[bot]",
  },
  baseIsAncestor: true,
  headRef: "site/new-example",
  headSha: "b".repeat(40),
  currentHeadSha: "b".repeat(40),
  changedPaths: ["apps/docs/examples/new-example.tsx"],
  tagSha: null,
  stableNpmAuditStatus: null,
  releaseVersionErrors: [],
  lockfileChange: null as null | Record<string, string | null>,
  canarySync: null as null | Record<string, unknown>,
};

function evaluate(overrides: Partial<typeof baseInput> = {}) {
  return evaluateMainPrPolicy({ ...baseInput, ...overrides });
}

function expectPolicyError(
  overrides: Partial<typeof baseInput>,
  expectedMessage: string | RegExp
) {
  expect(() => evaluate(overrides)).toThrowError(MainPrPolicyError);
  expect(() => evaluate(overrides)).toThrowError(expectedMessage);
}

describe("promotionVersionFromBranch", () => {
  it("accepts stable semver promotion branches", () => {
    expect(promotionVersionFromBranch("promote/v0.5.0")).toBe("0.5.0");
    expect(promotionVersionFromBranch("promote/v12.34.56")).toBe("12.34.56");
  });

  it("rejects prereleases, missing versions, and leading zeroes", () => {
    expect(promotionVersionFromBranch("promote/v0.5.0-rc.0")).toBeNull();
    expect(promotionVersionFromBranch("promote/v0.5")).toBeNull();
    expect(promotionVersionFromBranch("promote/v01.5.0")).toBeNull();
  });
});

describe("web-only main PR policy", () => {
  it("allows a non-empty apps/docs-only diff from an up-to-date site branch", () => {
    expect(evaluate()).toMatchObject({ kind: "site" });
  });

  it("rejects an empty diff", () => {
    expectPolicyError({ changedPaths: [] }, "at least one changed file");
  });

  it("rejects any path outside apps/docs", () => {
    expectPolicyError(
      {
        changedPaths: [
          "apps/docs/examples/new-example.tsx",
          "packages/core/src/index.ts",
        ],
      },
      /Disallowed paths: packages\/core\/src\/index\.ts/
    );
  });

  it("allows pnpm-lock.yaml when it only adds what an apps/docs dependency change needs", () => {
    expect(
      evaluate({ changedPaths: lockfileChangedPaths, lockfileChange })
    ).toMatchObject({ kind: "site", lockfileChanged: true });
    expect(evaluate()).toMatchObject({ kind: "site", lockfileChanged: false });
  });

  it("rejects pnpm-lock.yaml without the base and head lockfile data", () => {
    expectPolicyError(
      { changedPaths: lockfileChangedPaths },
      "lockfile data were not provided"
    );
  });

  it("rejects a lockfile change with no apps/docs/package.json change", () => {
    expectPolicyError(
      {
        changedPaths: ["apps/docs/examples/new-example.tsx", "pnpm-lock.yaml"],
        lockfileChange,
      },
      "apps/docs/package.json did not change."
    );
  });

  it("rejects a lockfile change that alters another importer", () => {
    expectPolicyError(
      {
        changedPaths: lockfileChangedPaths,
        lockfileChange: {
          ...lockfileChange,
          headLockfile: headLockfile.replace(
            "        specifier: ^1.0.0\n        version: 1.0.0",
            "        specifier: ^1.0.0\n        version: 1.0.1"
          ),
        },
      },
      "importer 'packages/core' changed"
    );
  });

  it("rejects a non-docs path beside an otherwise valid lockfile change", () => {
    expectPolicyError(
      {
        changedPaths: [...lockfileChangedPaths, "package.json"],
        lockfileChange,
      },
      /Disallowed paths: package\.json$/
    );
    expectPolicyError(
      {
        changedPaths: [...lockfileChangedPaths, "packages/core/pnpm-lock.yaml"],
        lockfileChange,
      },
      /Disallowed paths: packages\/core\/pnpm-lock\.yaml$/
    );
  });

  it("rejects a docs-only diff without the site branch prefix", () => {
    expectPolicyError(
      { headRef: "docs/new-example" },
      "must use either site/<name>"
    );
  });

  it("rejects forks and branches that do not contain current main", () => {
    expectPolicyError(
      { headRepository: "contributor/vgpu" },
      "must use a branch in this repository"
    );
    expectPolicyError(
      { baseIsAncestor: false },
      "must contain the current main base commit"
    );
  });

  it("rejects a branch that moved after the event was emitted", () => {
    expectPolicyError(
      { currentHeadSha: "c".repeat(40) },
      "The branch moved while main-policy was running"
    );
  });

  it("rejects a base branch that moved after the event was emitted", () => {
    expectPolicyError(
      { currentBaseSha: "d".repeat(40) },
      "The main branch moved while main-policy was running"
    );
  });

  it("reserves the one-time bootstrap base for a stable promotion", () => {
    expectPolicyError(
      {
        baseSha: BOOTSTRAP_MAIN_SHA,
        currentBaseSha: BOOTSTRAP_MAIN_SHA,
      },
      "bootstrap accepts only a promote/vX.Y.Z"
    );
  });
});

describe("production authorization continuity", () => {
  it("allows a PR when current main is already production-authorized", () => {
    expect(evaluate()).toMatchObject({ kind: "site" });
  });

  it(`rejects a missing ${PRODUCTION_AUTHORIZATION_CONTEXT} status`, () => {
    expectPolicyError(
      { baseProductionStatus: null },
      `has no '${PRODUCTION_AUTHORIZATION_CONTEXT}' status`
    );
  });

  it("rejects a pending parent authorization for both lanes", () => {
    const pendingStatus = {
      state: "pending",
      targetUrl: "https://github.com/vercel-labs/vgpu/actions/runs/1",
      creator: "github-actions[bot]",
    };
    expectPolicyError(
      { baseProductionStatus: pendingStatus },
      "is 'pending', not 'success'"
    );
    expectPolicyError(
      {
        headRef: "promote/v0.5.0",
        baseProductionStatus: pendingStatus,
      },
      "is 'pending', not 'success'"
    );
  });
});

describe("stable promotion main PR policy", () => {
  const promotionHead = "c".repeat(40);
  const promotionInput = {
    headRef: "promote/v0.5.0",
    headSha: promotionHead,
    currentHeadSha: promotionHead,
    changedPaths: ["packages/core/package.json"],
    tagSha: promotionHead,
    stableNpmAuditStatus: {
      state: "success",
      targetUrl: "https://github.com/vercel-labs/vgpu/actions/runs/1",
      creator: "github-actions[bot]",
    },
  };

  it("allows a pinned, published promotion with matching package versions", () => {
    expect(evaluate(promotionInput)).toMatchObject({
      kind: "promotion",
      tag: "v0.5.0",
      version: "0.5.0",
    });
  });

  it("fails closed before the stable tag exists", () => {
    expectPolicyError(
      { ...promotionInput, tagSha: null },
      "Stable tag v0.5.0 does not exist yet"
    );
  });

  it("requires the tag and promotion head to be the same commit", () => {
    expectPolicyError(
      { ...promotionInput, tagSha: "d".repeat(40) },
      "The tag and PR head must be the same commit"
    );
  });

  it(`requires a successful ${STABLE_NPM_AUDIT_CONTEXT} status`, () => {
    expectPolicyError(
      { ...promotionInput, stableNpmAuditStatus: null },
      `has no '${STABLE_NPM_AUDIT_CONTEXT}' status`
    );
    expectPolicyError(
      {
        ...promotionInput,
        stableNpmAuditStatus: {
          state: "failure",
          targetUrl: null,
          creator: null,
        },
      },
      `is 'failure', not 'success'`
    );
  });

  it("rejects mismatched fixed-package versions", () => {
    expectPolicyError(
      {
        ...promotionInput,
        releaseVersionErrors: ["@vgpu/core: 0.4.0 (expected 0.5.0)"],
      },
      "Promotion package validation failed"
    );
  });
});

describe("release package version validation", () => {
  it("accepts fixed public packages at the release version", () => {
    expect(
      validateReleasePackageVersions({
        fixedPackageNames: ["vgpu", "@vgpu/core"],
        expectedVersion: "0.5.0",
        manifests: [
          {
            manifestPath: "packages/vgpu-api/package.json",
            manifest: { name: "vgpu", version: "0.5.0" },
          },
          {
            manifestPath: "packages/core/package.json",
            manifest: { name: "@vgpu/core", version: "0.5.0" },
          },
          {
            manifestPath: "apps/docs/package.json",
            manifest: { name: "docs", private: true, version: "0.1.0" },
          },
        ],
      })
    ).toEqual([]);
  });

  it("reports missing, mismatched, and ungrouped public packages", () => {
    expect(
      validateReleasePackageVersions({
        fixedPackageNames: ["vgpu", "@vgpu/core"],
        expectedVersion: "0.5.0",
        manifests: [
          {
            manifestPath: "packages/vgpu-api/package.json",
            manifest: { name: "vgpu", version: "0.4.0" },
          },
          {
            manifestPath: "packages/extra/package.json",
            manifest: { name: "extra", version: "1.0.0" },
          },
        ],
      })
    ).toEqual([
      "vgpu: 0.4.0 (expected 0.5.0)",
      "@vgpu/core: package.json not found",
      "extra: public workspace package missing from the fixed group",
    ]);
  });

  it("rejects a fixed package made private", () => {
    expect(
      validateReleasePackageVersions({
        fixedPackageNames: ["vgpu"],
        expectedVersion: "0.5.0",
        manifests: [
          {
            manifestPath: "packages/vgpu-api/package.json",
            manifest: { name: "vgpu", version: "0.5.0", private: true },
          },
        ],
      })
    ).toContain("vgpu: package.json must not be private");
  });
});

describe("CI synchronization main PR policy", () => {
  // The real case this lane exists for: main eae26e18 still runs the retired macos-14 image in
  // ci.yml, and canary 7bbd7bcd already has the macos-15 version. The entries are the real
  // `git ls-tree` lines of that file on each commit.
  const mainSha = "eae26e18b830b2bd49272face5f231f7e71eebf3";
  const canarySha = "7bbd7bcd3ca3f51c9843a2df5d9a47a8b4791d98";
  const ciWorkflow = ".github/workflows/ci.yml";
  const canaryCiEntry = "100644 blob 3551c03594fbf30c067838c0c2dbc4737367dbb7";
  const mainCiEntry = "100644 blob f6117bb8acacd79562c7ee5f0065d4c4ebf4a840";
  const otherWorkflow = ".github/workflows/snapshots.yml";
  const otherEntry = "100644 blob 1111111111111111111111111111111111111111";

  const outside =
    "100644 blob 2222222222222222222222222222222222222222\tpackage.json";

  function sync(
    candidate: [string, string][],
    canary: [string, string][],
    overrides: Record<string, unknown> = {}
  ) {
    return {
      referenceSha: canarySha,
      currentCanarySha: canarySha,
      candidateEntries: new Map(candidate),
      canaryEntries: new Map(canary),
      baseOutside: outside,
      candidateOutside: outside,
      ...overrides,
    };
  }

  const ciSyncInput = {
    baseSha: mainSha,
    currentBaseSha: mainSha,
    headRef: "ci-sync/macos-15-runner",
    changedPaths: [ciWorkflow],
    canarySync: sync(
      [[ciWorkflow, canaryCiEntry]],
      [
        [ciWorkflow, canaryCiEntry],
        [otherWorkflow, otherEntry],
      ]
    ),
  };

  it("allows ci.yml from canary onto main eae26e18", () => {
    expect(evaluate(ciSyncInput)).toMatchObject({
      kind: "ci-sync",
      referenceSha: canarySha,
    });
  });

  it("allows deleting a workflow that canary deleted", () => {
    expect(
      evaluate({
        ...ciSyncInput,
        changedPaths: [otherWorkflow],
        canarySync: sync([], [[ciWorkflow, canaryCiEntry]]),
      })
    ).toMatchObject({ kind: "ci-sync" });
  });

  it("rejects a workflow that differs from canary", () => {
    expectPolicyError(
      {
        ...ciSyncInput,
        canarySync: sync(
          [[ciWorkflow, mainCiEntry]],
          [[ciWorkflow, canaryCiEntry]]
        ),
      },
      /Not identical: \.github\/workflows\/ci\.yml \(differs from canary\)/
    );
  });

  it("rejects a same-content workflow with another file mode", () => {
    expectPolicyError(
      {
        ...ciSyncInput,
        canarySync: sync(
          [[ciWorkflow, canaryCiEntry.replace("100644", "100755")]],
          [[ciWorkflow, canaryCiEntry]]
        ),
      },
      "differs from canary"
    );
  });

  it("rejects a symlink or a submodule entry even when canary has the same one", () => {
    for (const entry of [
      canaryCiEntry.replace("100644", "120000"),
      canaryCiEntry.replace("100644 blob", "160000 commit"),
    ]) {
      expectPolicyError(
        {
          ...ciSyncInput,
          canarySync: sync([[ciWorkflow, entry]], [[ciWorkflow, entry]]),
        },
        /ci\.yml \(is not a regular file\)/
      );
    }
  });

  it("rejects a tree entry that changed outside .github/workflows", () => {
    expectPolicyError(
      {
        ...ciSyncInput,
        canarySync: {
          ...ciSyncInput.canarySync,
          candidateOutside: `${outside}\n040000 tree 4b825dc642cb6eb9a060e54bf8d69288fbee4904\tempty`,
        },
      },
      "a tree entry outside that directory differs from main"
    );
  });

  it("rejects a workflow canary does not have and a deletion canary did not make", () => {
    expectPolicyError(
      {
        ...ciSyncInput,
        changedPaths: [".github/workflows/new.yml"],
        canarySync: sync(
          [[".github/workflows/new.yml", otherEntry]],
          [[ciWorkflow, canaryCiEntry]]
        ),
      },
      /new\.yml \(does not exist on canary\)/
    );
    expectPolicyError(
      {
        ...ciSyncInput,
        canarySync: sync([], [[ciWorkflow, canaryCiEntry]]),
      },
      /ci\.yml \(still exists on canary\)/
    );
  });

  it("rejects any path outside .github/workflows", () => {
    for (const path of [
      "scripts/lib/main-pr-policy.mjs",
      "packages/core/src/index.ts",
      "apps/docs/package.json",
      "pnpm-lock.yaml",
      ".github/dawn/Dockerfile",
      ".github/workflows",
      "x/.github/workflows/ci.yml",
    ]) {
      expectPolicyError(
        { ...ciSyncInput, changedPaths: [path] },
        `Disallowed paths: ${path}`
      );
    }
  });

  it("rejects a mixed diff even when its workflow matches canary", () => {
    expectPolicyError(
      {
        ...ciSyncInput,
        changedPaths: [ciWorkflow, "apps/docs/examples/new-example.tsx"],
      },
      /Disallowed paths: apps\/docs\/examples\/new-example\.tsx$/
    );
    expectPolicyError(
      {
        ...ciSyncInput,
        changedPaths: [ciWorkflow, "packages/core/package.json"],
      },
      /Disallowed paths: packages\/core\/package\.json$/
    );
  });

  it("rejects a fork", () => {
    expectPolicyError(
      { ...ciSyncInput, headRepository: "contributor/vgpu" },
      "must use a branch in this repository"
    );
  });

  it("fails closed without the canary reference data", () => {
    expectPolicyError(
      { ...ciSyncInput, canarySync: null },
      "canary reference data were not provided"
    );
    expectPolicyError(
      {
        ...ciSyncInput,
        canarySync: sync([], [], { referenceSha: "canary" }),
      },
      "canary reference data were not provided"
    );
  });

  it("rejects an evaluation that ran from a canary commit that is no longer the tip", () => {
    expectPolicyError(
      {
        ...ciSyncInput,
        canarySync: {
          ...ciSyncInput.canarySync,
          currentCanarySha: "9".repeat(40),
        },
      },
      "canary moved"
    );
  });

  it("keeps the lanes apart", () => {
    // A site/* branch cannot carry a workflow, and the CI lane keeps the shared main rules.
    expectPolicyError(
      { ...ciSyncInput, headRef: "site/macos-15-runner" },
      /Disallowed paths: \.github\/workflows\/ci\.yml/
    );
    expectPolicyError(
      { ...ciSyncInput, headRef: "ci-sync/" },
      "must use either site/<name>"
    );
    expectPolicyError(
      { ...ciSyncInput, changedPaths: [] },
      "at least one changed file"
    );
    expectPolicyError(
      { ...ciSyncInput, baseProductionStatus: null },
      `has no '${PRODUCTION_AUTHORIZATION_CONTEXT}' status`
    );
    expectPolicyError(
      {
        ...ciSyncInput,
        baseSha: BOOTSTRAP_MAIN_SHA,
        currentBaseSha: BOOTSTRAP_MAIN_SHA,
      },
      "bootstrap accepts only a promote/vX.Y.Z"
    );
  });
});
