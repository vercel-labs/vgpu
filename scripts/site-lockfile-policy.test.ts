import { describe, expect, it } from "vitest";
import {
  baseLockfile,
  headLockfile,
  headManifest,
  lockfileChange,
  lockfileChangedPaths,
} from "./fixtures/site-lockfile.mjs";
import {
  isSiteLanePath,
  parsePnpmLockfile,
  siteLockfileViolation,
} from "./lib/site-lockfile-policy.mjs";

type Change = typeof lockfileChange;

function violation(
  overrides: Partial<Record<keyof Change, string | null>> = {},
  changedPaths = lockfileChangedPaths
) {
  return siteLockfileViolation({
    changedPaths,
    lockfileChange: { ...lockfileChange, ...overrides },
  });
}

/** Replaces one exact occurrence, so a fixture edit that silently matches nothing fails. */
function edit(text: string, search: string, replacement: string) {
  expect(text.split(search)).toHaveLength(2);
  return text.replace(search, replacement);
}

describe("isSiteLanePath", () => {
  it("accepts apps/docs files and only the root lockfile", () => {
    expect(isSiteLanePath("apps/docs/package.json")).toBe(true);
    expect(isSiteLanePath("pnpm-lock.yaml")).toBe(true);
    expect(isSiteLanePath("packages/core/pnpm-lock.yaml")).toBe(false);
    expect(isSiteLanePath("package.json")).toBe(false);
    expect(isSiteLanePath("pnpm-workspace.yaml")).toBe(false);
  });
});

describe("parsePnpmLockfile", () => {
  it("reads mappings, one-line values, and lists", () => {
    const root = parsePnpmLockfile(headLockfile);
    expect([...root.map.keys()]).toEqual([
      "lockfileVersion",
      "settings",
      "overrides",
      "importers",
      "packages",
      "snapshots",
    ]);
    const widget = root.map
      .get("snapshots")
      .map.get("widget@0.2.1(react@19.2.8)");
    expect(widget.map.get("dependencies").map.get("widget-core").value).toBe(
      "3.1.1"
    );
    expect(widget.map.get("transitivePeerDependencies").list).toEqual([
      "'@types/react'",
    ]);
  });

  it("treats a quoted key and its plain form as the same key", () => {
    expect(() =>
      parsePnpmLockfile("packages:\n  tiny@1.0.0: {}\n  'tiny@1.0.0': {}\n")
    ).toThrowError("duplicate key 'tiny@1.0.0'");
  });

  it.each([
    ["a comment", "# note\nlockfileVersion: '9.0'\n"],
    ["a trailing comment", "lockfileVersion: '9.0' # note\n"],
    ["a tab", "settings:\n\tautoInstallPeers: true\n"],
    ["a carriage return", "lockfileVersion: '9.0'\r\n"],
    ["an anchor", "overrides: &shared\n  vite: ^6.4.3\n"],
    ["an alias", "overrides:\n  vite: *shared\n"],
    ["a merge key", "overrides:\n  <<: {vite: ^6.4.3}\n"],
    ["a tag", "overrides:\n  vite: !!str 6\n"],
    ["a block scalar", "overrides:\n  vite: |\n    6\n"],
    ["a double-quoted value", 'overrides:\n  vite: "6"\n'],
    ["a double-quoted key", 'overrides:\n  "vite": 6\n'],
    ["an escaped quote", "overrides:\n  vite: 'a''b'\n"],
    ["an unclosed flow mapping", "packages:\n  a@1.0.0: {integrity: x,\n"],
    ["a continued plain value", "overrides:\n  vite: 6\n    more: 7\n"],
    ["odd indentation", "overrides:\n   vite: 6\n"],
    ["a skipped level", "overrides:\n      vite: 6\n"],
    ["a key with no value", "overrides:\nsettings:\n  a: true\n"],
    ["a trailing key with no value", "settings:\n  a: true\noverrides:\n"],
    ["an explicit key", "overrides:\n  ? vite\n  : 6\n"],
    ["a document marker", "---\nlockfileVersion: '9.0'\n"],
    ["a top-level list", "- a\n"],
    ["a list mixed into a mapping", "overrides:\n  vite: 6\n  - a\n"],
    ["a key after list items", "overrides:\n  - a\n  vite: 6\n"],
    ["a non-ASCII character", "overrides:\n  vite: 6 \n"],
  ])("rejects %s", (_name, text) => {
    expect(() => parsePnpmLockfile(text)).toThrowError(/line \d+|no value/);
  });
});

describe("siteLockfileViolation", () => {
  it("ignores a change that does not touch the lockfile", () => {
    expect(
      siteLockfileViolation({
        changedPaths: ["apps/docs/package.json"],
        lockfileChange: null,
      })
    ).toBeNull();
  });

  it("accepts the lockfile entries a new apps/docs dependency needs", () => {
    expect(violation()).toBeNull();
  });

  it("accepts removing an apps/docs dependency that other entries still use", () => {
    expect(
      violation({
        baseLockfile: edit(
          baseLockfile,
          "  apps/docs:\n    dependencies:\n",
          "  apps/docs:\n    dependencies:\n      tiny:\n        specifier: ^1.0.0\n        version: 1.0.0\n"
        ),
        headLockfile: baseLockfile,
        baseManifest: edit(headManifest, '"widget":"0.2.1"', '"tiny":"^1.0.0"'),
        headManifest: edit(headManifest, ',"widget":"0.2.1"', ""),
      })
    ).toBeNull();
  });

  it("rejects a lockfile change without an apps/docs/package.json change", () => {
    expect(
      violation({}, ["apps/docs/examples/new-example.tsx", "pnpm-lock.yaml"])
    ).toMatch("apps/docs/package.json did not change.");
  });

  it("rejects a manifest change that does not change a dependency", () => {
    expect(
      violation({
        baseManifest: edit(headManifest, '"name":"docs"', '"name":"site"'),
      })
    ).toMatch("did not change any dependency");
  });

  it("rejects missing evidence", () => {
    expect(
      siteLockfileViolation({
        changedPaths: lockfileChangedPaths,
        lockfileChange: null,
      })
    ).toMatch("were not provided");
    expect(violation({ baseLockfile: null })).toMatch("blob is missing");
    expect(violation({ headLockfile: null })).toMatch("blob is missing");
    expect(violation({ headManifest: null })).toMatch("is missing");
    expect(violation({ headManifest: "{" })).toMatch("not valid JSON");
  });

  it("rejects a change to another importer", () => {
    expect(
      violation({
        headLockfile: edit(
          headLockfile,
          "        specifier: ^1.0.0\n        version: 1.0.0",
          "        specifier: ^1.0.0\n        version: 1.0.1"
        ),
      })
    ).toMatch("importer 'packages/core' changed");
  });

  it("rejects an added or removed importer", () => {
    expect(
      violation({
        headLockfile: edit(
          headLockfile,
          "\npackages:\n",
          "\n  packages/extra:\n    dependencies:\n      tiny:\n        specifier: ^1.0.0\n        version: 1.0.0\n\npackages:\n"
        ),
      })
    ).toMatch("importers must keep the same entries (added: packages/extra");
  });

  it("rejects a change to any other lockfile section", () => {
    expect(
      violation({
        headLockfile: edit(headLockfile, "vite: ^6.4.3", "vite: ^6.4.4"),
      })
    ).toMatch("lockfile section 'overrides' changed");
    expect(
      violation({
        headLockfile: edit(
          headLockfile,
          "\nimporters:\n",
          "\npatchedDependencies:\n  tiny@1.0.0:\n    hash: abc\n    path: patches/tiny.patch\n\nimporters:\n"
        ),
      })
    ).toMatch("top-level sections must keep the same entries");
  });

  it("rejects a modified or removed existing package or snapshot", () => {
    expect(
      violation({
        headLockfile: edit(headLockfile, "sha512-AAAAtiny==", "sha512-BBBBtiny=="),
      })
    ).toMatch("packages entry 'tiny@1.0.0' was modified");
    expect(
      violation({
        headLockfile: edit(
          headLockfile,
          "  tiny@1.0.0: {}\n",
          "  tiny@1.0.0:\n    dependencies:\n      widget-core: 3.1.1\n"
        ),
      })
    ).toMatch("snapshots entry 'tiny@1.0.0' was modified");
    expect(
      violation({
        headLockfile: edit(headLockfile, "  typescript@5.9.3: {}\n\n", ""),
      })
    ).toMatch("snapshots entry 'typescript@5.9.3' was removed");
  });

  it("rejects a re-resolved apps/docs dependency the manifest did not change", () => {
    expect(
      violation({
        headLockfile: edit(
          headLockfile,
          "        specifier: 19.2.8\n        version: 19.2.8\n      widget:",
          "        specifier: 19.2.8\n        version: 19.2.9\n      widget:"
        ),
      })
    ).toMatch("changed dependencies 'react'");
  });

  it("rejects an importer specifier that differs from the manifest", () => {
    expect(
      violation({
        headLockfile: edit(headLockfile, "specifier: 0.2.1", "specifier: ^0.2.1"),
      })
    ).toMatch("has specifier ^0.2.1");
    expect(
      violation({
        headManifest: edit(
          headManifest,
          '"widget":"0.2.1"',
          '"widget":"0.2.1","gadget":"1.0.0"'
        ),
      })
    ).toMatch("has no dependencies entry for 'gadget'");
  });

  it("rejects other changes inside the apps/docs importer", () => {
    expect(
      violation({
        headLockfile: edit(
          headLockfile,
          "  apps/docs:\n",
          "  apps/docs:\n    dependenciesMeta:\n      widget:\n        injected: true\n"
        ),
      })
    ).toMatch("importer 'apps/docs' changed 'dependenciesMeta'");
  });

  it("rejects an added snapshot the changed dependency does not reach", () => {
    expect(
      violation({
        headLockfile: `${headLockfile}\n  stray@1.0.0: {}\n`,
      })
    ).toMatch("added snapshots are not required");
  });

  it("rejects an added package without an added snapshot", () => {
    expect(
      violation({
        headLockfile: edit(
          headLockfile,
          "  widget-core@3.1.1:\n",
          "  stray@1.0.0:\n    resolution: {integrity: sha512-AAAAstray==}\n\n  widget-core@3.1.1:\n"
        ),
      })
    ).toMatch("added package 'stray@1.0.0' has no added snapshot");
  });

  it("rejects an added snapshot without its package entry", () => {
    expect(
      violation({
        headLockfile: edit(
          headLockfile,
          "  widget-core@3.1.1:\n    resolution: {integrity: sha512-AAAAwidgetcore==}\n\n",
          ""
        ),
      })
    ).toMatch("'widget-core@3.1.1' has no 'packages' entry");
  });

  it("rejects an added package that does not resolve from the registry by integrity", () => {
    expect(
      violation({
        headLockfile: edit(
          headLockfile,
          "{integrity: sha512-AAAAwidget==}",
          "{integrity: sha512-AAAAwidget==, tarball: https://example.com/widget.tgz}"
        ),
      })
    ).toMatch("must resolve from the registry");
  });

  it("rejects a lockfile it cannot read strictly", () => {
    expect(
      violation({ headLockfile: `${headLockfile}# trailing comment\n` })
    ).toMatch(/head pnpm-lock\.yaml: line \d+/);
    expect(
      violation({
        baseLockfile: edit(baseLockfile, "'9.0'", "'6.0'"),
        headLockfile: edit(headLockfile, "'9.0'", "'6.0'"),
      })
    ).toMatch("only lockfileVersion '9.0' is supported");
  });
});
