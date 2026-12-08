import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  baseLockfile,
  headLockfile,
  headManifest,
  integrity,
  lockfileChange,
  lockfileChangedPaths,
} from "./fixtures/site-lockfile.mjs";
import {
  isSiteLanePath,
  parsePnpmLockfile,
  siteLockfileViolation,
} from "./lib/site-lockfile-policy.mjs";

type Change = typeof lockfileChange;
type Node =
  | { kind: "scalar"; text: string; isString: boolean }
  | { kind: "list"; items: Node[] }
  | { kind: "map"; map: Map<string, Node> };

const repositoryRoot = resolve(import.meta.dirname, "..");
// The YAML library pnpm's lockfile reader is built on, as hoisted by the workspace install. It is
// a test oracle only: the policy itself runs from a checkout that has no node_modules.
const yaml = createRequire(
  resolve(repositoryRoot, "node_modules/.pnpm/node_modules/index.js")
)("js-yaml") as { load(text: string): unknown };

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

/** The value a YAML parser must produce for a tree the strict reader accepted. */
function toPlain(node: Node): unknown {
  if (node.kind === "map") {
    return Object.fromEntries(
      [...node.map].map(([key, child]) => [key, toPlain(child)])
    );
  }
  if (node.kind === "list") return node.items.map(toPlain);
  return node.isString ? node.text : yaml.load(node.text);
}

/** Either the strict reader rejects the text, or it reads exactly what the YAML library reads. */
function expectRejectedOrIdentical(text: string) {
  let tree: Node;
  try {
    tree = parsePnpmLockfile(text);
  } catch {
    return "rejected";
  }
  expect(toPlain(tree)).toEqual(yaml.load(text));
  return "identical";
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
  it("reads mappings, flow collections, lists, and scalar types", () => {
    const root = parsePnpmLockfile(headLockfile) as Node & { kind: "map" };
    expect(toPlain(root)).toEqual(yaml.load(headLockfile));
    expect(
      toPlain(
        parsePnpmLockfile(
          "a:\n  engines: {node: ^22.18.0 || >=24.11.0, npm: '>=8, <9'}\n  cpu: [arm64, x64]\n  none: {}\n  hasBin: true\n  version: '1.0'\n"
        )
      )
    ).toEqual({
      a: {
        engines: { node: "^22.18.0 || >=24.11.0", npm: ">=8, <9" },
        cpu: ["arm64", "x64"],
        none: {},
        hasBin: true,
        version: "1.0",
      },
    });
  });

  it("reads the repository's own lockfile exactly as the YAML library does", () => {
    const text = readFileSync(resolve(repositoryRoot, "pnpm-lock.yaml"), "utf8");
    expect(expectRejectedOrIdentical(text)).toBe("identical");
  });

  it("treats a quoted key and its plain form as the same key", () => {
    expect(() =>
      parsePnpmLockfile("packages:\n  tiny@1.0.0: {}\n  'tiny@1.0.0': {}\n")
    ).toThrowError("duplicate key 'tiny@1.0.0'");
  });

  it("keeps a quoted number apart from a bare one", () => {
    const quoted = parsePnpmLockfile("a:\n  b: '19'\n") as any;
    const bare = parsePnpmLockfile("a:\n  b: 19\n") as any;
    expect(quoted.map.get("a").map.get("b").isString).toBe(true);
    expect(bare.map.get("a").map.get("b").isString).toBe(false);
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
    ["an alias inside a flow mapping", "packages:\n  a@1.0.0: {integrity: *x}\n"],
    ["a tag inside a flow mapping", "packages:\n  a@1.0.0: {integrity: !!str x}\n"],
    ["a comment after a flow mapping", "packages:\n  a@1.0.0: {integrity: x} #}\n"],
    ["a nested flow mapping", "packages:\n  a@1.0.0: {a: {b: c}}\n"],
    ["a duplicate flow key", "packages:\n  a@1.0.0: {a: b, a: c}\n"],
    ["a flow entry without a value", "packages:\n  a@1.0.0: {a}\n"],
    ["a flow list with a mapping", "packages:\n  a@1.0.0: [a: b]\n"],
    ["a continued plain value", "overrides:\n  vite: 6\n    more: 7\n"],
    ["odd indentation", "overrides:\n   vite: 6\n"],
    ["a skipped level", "overrides:\n      vite: 6\n"],
    ["a key with no value", "overrides:\nsettings:\n  a: true\n"],
    ["a trailing key with no value", "settings:\n  a: true\noverrides:\n"],
    ["an explicit key", "overrides:\n  ? vite\n  : 6\n"],
    ["a numeric plain key", "overrides:\n  1.0: 6\n"],
    ["a hexadecimal plain key", "overrides:\n  0x1f: 6\n"],
    ["a boolean plain key", "overrides:\n  True: 6\n"],
    ["a null plain key", "overrides:\n  null: 6\n"],
    ["a document marker", "---\nlockfileVersion: '9.0'\n"],
    ["a top-level list", "- a\n"],
    ["a list mixed into a mapping", "overrides:\n  vite: 6\n  - a\n"],
    ["a key after list items", "overrides:\n  - a\n  vite: 6\n"],
    ["a non-ASCII character", "overrides:\n  vite: 6\u00a0\n"],
  ])("rejects %s", (_name, text) => {
    expect(() => parsePnpmLockfile(text)).toThrowError(/line \d+|no value/);
  });

  it("never reads a scalar differently from the YAML library", () => {
    const scalars = [
      "abc", "1.27.0", "19", "1.0", "1.", ".5", "-1", "+1", "0x1f", "0o17",
      "017", "0b101", "1e3", "1_000", "1:30", "190:20:30.15", ".inf", "-.INF",
      ".NaN", "true", "True", "FALSE", "null", "Null", "~", "yes", "No", "on",
      "off", "y", "n", "2001-12-14", "2001-12-14T21:59:43Z", "2001-12-14 21:59",
      "^6.4.3", "~1.2.3", "1.2.3-rc.1", "latest", "link:../wgsl",
      "0.2.1(@types/react@19.2.18)(react@19.2.8)", "a b", "a:b", "a#b",
      "sha512-AAAA==", "e3", "0x", "1.2.3.4", "1e", "_1", ".", "..", "1,2",
    ];
    for (const scalar of scalars) {
      for (const text of [
        `a:\n  b: ${scalar}\n`,
        `a:\n  ${scalar}: x\n`,
        `a:\n  - ${scalar}\n`,
        `a:\n  b: {c: ${scalar}}\n`,
        `a:\n  b: [${scalar}]\n`,
      ]) {
        expectRejectedOrIdentical(text);
      }
    }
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

  it("accepts a caret or tilde specifier the resolved version satisfies", () => {
    for (const specifier of ["^0.2.0", "~0.2.1", "^0.2.1"]) {
      expect(
        violation({
          headLockfile: edit(headLockfile, "specifier: 0.2.1", `specifier: ${specifier}`),
          headManifest: edit(headManifest, '"widget":"0.2.1"', `"widget":"${specifier}"`),
        })
      ).toBeNull();
    }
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

  it("rejects the exception while another workspace links the docs app", () => {
    const link =
      "  packages/core:\n    dependencies:\n      docs:\n        specifier: workspace:*\n        version: link:../../apps/docs\n";
    expect(
      violation({
        baseLockfile: edit(baseLockfile, "  packages/core:\n    dependencies:\n", link),
        headLockfile: edit(headLockfile, "  packages/core:\n    dependencies:\n", link),
      })
    ).toMatch("importer 'packages/core' links 'apps/docs'");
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
        headLockfile: edit(headLockfile, integrity("tiny"), integrity("other")),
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

  it("rejects an importer entry that disagrees with the manifest", () => {
    expect(
      violation({
        headLockfile: edit(headLockfile, "specifier: 0.2.1", "specifier: ^0.2.1"),
      })
    ).toMatch("has specifier '^0.2.1'");
    expect(
      violation({
        headManifest: edit(
          headManifest,
          '"widget":"0.2.1"',
          '"widget":"0.2.1","gadget":"1.0.0"'
        ),
      })
    ).toMatch("dependencies 'gadget' is missing");
    expect(
      violation({
        headLockfile: edit(headLockfile, "specifier: 0.2.1", "specifier: ^0.3.0"),
        headManifest: edit(headManifest, '"widget":"0.2.1"', '"widget":"^0.3.0"'),
      })
    ).toMatch("resolves to 0.2.1, which '^0.3.0' does not accept");
  });

  it("rejects a specifier whose lockfile spelling is not a string", () => {
    const numericManifest = (version: string) =>
      edit(headManifest, '"widget":"0.2.1"', `"widget":"${version}"`);
    expect(
      violation({
        headLockfile: edit(headLockfile, "specifier: 0.2.1", "specifier: 19"),
        headManifest: numericManifest("19"),
      })
    ).toMatch("specifier is not a string");
  });

  it.each([
    ["latest", "0.2.1(react@19.2.8)"],
    ["workspace:*", "link:../../packages/core"],
    ["npm:other@0.2.1", "other@0.2.1"],
    ["https://example.com/widget.tgz", "https://example.com/widget.tgz"],
    [">=0.2.0", "0.2.1(react@19.2.8)"],
  ])("rejects the unsupported dependency form %s", (specifier, version) => {
    expect(
      violation({
        headLockfile: edit(
          edit(headLockfile, "specifier: 0.2.1", `specifier: '${specifier}'`),
          "version: 0.2.1(react@19.2.8)",
          `version: ${version}`
        ),
        headManifest: edit(headManifest, '"widget":"0.2.1"', `"widget":"${specifier}"`),
      })
    ).toMatch("is not a registry dependency with an exact, ^ or ~ version");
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

  it("rejects a new dependency edge that points to no snapshot", () => {
    expect(
      violation({
        headLockfile: edit(
          headLockfile,
          "version: 0.2.1(react@19.2.8)",
          "version: 0.2.1"
        ),
      })
    ).toMatch("points to 'widget@0.2.1', which has no snapshot");
    expect(
      violation({
        headLockfile: edit(headLockfile, "widget-core: 3.1.1", "widget-core: 3.1.2"),
      })
    ).toMatch("points to 'widget-core@3.1.2', which has no snapshot");
  });

  it("rejects an added snapshot the changed dependency does not reach", () => {
    expect(
      violation({
        headLockfile: `${headLockfile}\n  stray@1.0.0: {}\n`,
      })
    ).toMatch("added snapshots are not required");
  });

  it("rejects an added snapshot that installs where another snapshot does", () => {
    // pnpm installs widget@0.2.1(react@19.2.8) into the directory widget@0.2.1_react@19.2.8,
    // which is also where an existing entry spelled with an underscore lives.
    const existing = "\n  widget@0.2.1_react@19.2.8: {}\n";
    expect(
      violation({
        baseLockfile: `${baseLockfile}${existing}`,
        headLockfile: `${headLockfile}${existing}`,
      })
    ).toMatch(
      "install into the same location 'widget@0.2.1_react@19.2.8'"
    );
  });

  it("rejects an added snapshot that is not a canonical registry entry", () => {
    for (const key of [
      "widget@0.2.1(patch_hash=abc)",
      "widget@0.2.1(react@19.2.8",
      "Widget@0.2.1",
      "widget@0.2.1+build",
      "'widget@https://example.com/widget.tgz'",
      "'widget@file:../widget'",
    ]) {
      expect(
        violation({
          headLockfile: edit(headLockfile, "  widget@0.2.1(react@19.2.8):\n", `  ${key}:\n`),
        })
      ).toMatch(/is not a registry 'name@version\(peers\)' entry|unsupported key/);
    }
  });

  it("rejects fields that would change the graph pnpm builds from an added entry", () => {
    expect(
      violation({
        headLockfile: edit(
          headLockfile,
          "    peerDependencies:\n      react: '>=18'\n",
          "    peerDependencies:\n      react: '>=18'\n    dependencies:\n      tiny: 1.0.0\n"
        ),
      })
    ).toMatch("added package 'widget@0.2.1' has unsupported field 'dependencies'");
    expect(
      violation({
        headLockfile: edit(
          headLockfile,
          "    transitivePeerDependencies:\n",
          `    resolution: {integrity: ${integrity("other")}}\n    transitivePeerDependencies:\n`
        ),
      })
    ).toMatch("has unsupported field 'resolution'");
    expect(
      violation({
        headLockfile: edit(headLockfile, "widget-core: 3.1.1", "widget-core: link:../core"),
      })
    ).toMatch("is not a registry version");
  });

  it("rejects an added package without an added snapshot", () => {
    expect(
      violation({
        headLockfile: edit(
          headLockfile,
          "  widget-core@3.1.1:\n",
          `  stray@1.0.0:\n    resolution: {integrity: ${integrity("stray")}}\n\n  widget-core@3.1.1:\n`
        ),
      })
    ).toMatch("added package 'stray@1.0.0' has no added snapshot");
  });

  it("rejects an added snapshot without its package entry", () => {
    expect(
      violation({
        headLockfile: edit(
          headLockfile,
          `  widget-core@3.1.1:\n    resolution: {integrity: ${integrity("widgetcore")}}\n\n`,
          ""
        ),
      })
    ).toMatch("'widget-core@3.1.1' has no 'packages' entry");
  });

  it("rejects an added package that does not resolve from the registry by sha512", () => {
    const widget = `{integrity: ${integrity("widget")}}`;
    for (const resolution of [
      `{integrity: ${integrity("widget")}, tarball: https://example.com/widget.tgz}`,
      "{tarball: https://example.com/widget.tgz}",
      "{integrity: sha512-AAAA==}",
      "{integrity: sha1-AAAAAAAAAAAAAAAAAAAAAAAAAAA=}",
      `{integrity: ${integrity("widget").replace(/.==$/, "B==")}}`,
    ]) {
      expect(
        violation({ headLockfile: edit(headLockfile, widget, resolution) })
      ).toMatch("must resolve from the registry");
    }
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
    expect(
      violation({
        baseLockfile: edit(baseLockfile, "'9.0'", "9.0"),
        headLockfile: edit(headLockfile, "'9.0'", "9.0"),
      })
    ).toMatch("only lockfileVersion '9.0' is supported");
  });
});
