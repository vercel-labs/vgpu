// The web-only lane (`site/<name>` into `main`) may change `apps/docs/**` and nothing else, with
// one exception implemented here: the root `pnpm-lock.yaml` may change when the change is exactly
// what a dependency edit in `apps/docs/package.json` produces.
//
// Everything in this file treats the candidate as data. It receives the base and head blobs of the
// lockfile and of the docs manifest as strings and never installs, imports, or runs anything. The
// trusted policy checkout has no `node_modules`, so the lockfile is read by the strict reader
// below instead of a YAML library. The reader accepts only the subset of YAML that pnpm writes and
// rejects everything else, so a lockfile it accepts cannot mean something different to pnpm.

export const SITE_LOCKFILE_PATH = "pnpm-lock.yaml";
export const SITE_MANIFEST_PATH = "apps/docs/package.json";
export const SITE_IMPORTER = "apps/docs";

const SUPPORTED_LOCKFILE_VERSION = "'9.0'";
const DEPENDENCY_FIELDS = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
];
const PRINTABLE_ASCII = /^[\x20-\x7e]*$/;
const PLAIN_KEY = /^[A-Za-z0-9_./][A-Za-z0-9_./@()^+=-]*$/;
const QUOTED_KEY = /^'([^']+)'(.*)$/;
const QUOTED_SCALAR = /^'[^']*'$/;
const PLAIN_SCALAR_START = /^[A-Za-z0-9_./^~]/;
const REGISTRY_RESOLUTION = /^\{integrity: sha512-[A-Za-z0-9+/]+={0,2}\}$/;

class SiteLockfileError extends Error {}

function fail(message) {
  throw new SiteLockfileError(message);
}

/** Returns whether a changed path is one the web-only lane can ever accept. */
export function isSiteLanePath(path) {
  return path.startsWith("apps/docs/") || path === SITE_LOCKFILE_PATH;
}

function validateScalar(value, lineNumber) {
  const valid = value.startsWith("'")
    ? QUOTED_SCALAR.test(value)
    : value.startsWith("{")
    ? value.endsWith("}")
    : value.startsWith("[")
    ? value.endsWith("]")
    : PLAIN_SCALAR_START.test(value) &&
      !value.includes(" #") &&
      !value.includes(": ") &&
      !value.endsWith(":") &&
      !value.endsWith(" ");
  if (!valid) {
    fail(`line ${lineNumber}: unsupported value syntax.`);
  }
}

function splitKey(content, lineNumber) {
  let key;
  let rest;
  const quoted = QUOTED_KEY.exec(content);
  if (quoted) {
    [, key, rest] = quoted;
  } else {
    const separator = content.indexOf(": ");
    const end =
      separator !== -1
        ? separator
        : content.endsWith(":")
        ? content.length - 1
        : -1;
    if (end === -1) fail(`line ${lineNumber}: expected 'key:'.`);
    key = content.slice(0, end);
    rest = content.slice(end);
    if (!PLAIN_KEY.test(key)) {
      fail(`line ${lineNumber}: unsupported key syntax.`);
    }
  }

  if (rest === ":") return { key, value: null };
  if (!rest.startsWith(": ")) fail(`line ${lineNumber}: expected 'key:'.`);
  const value = rest.slice(2);
  validateScalar(value, lineNumber);
  return { key, value };
}

/**
 * Reads a pnpm lockfile into nested nodes `{ value, map, list }`. Exactly one of the three is set:
 * `value` is the raw text of a one-line scalar or flow collection, `map` is a `Map` of child
 * nodes, and `list` is an array of raw scalars. Anything pnpm does not write is an error: tabs,
 * comments, anchors, aliases, tags, block scalars, double quotes, multi-line values, documents
 * markers, odd indentation, duplicate keys, and keys with neither a value nor children.
 */
export function parsePnpmLockfile(text) {
  if (typeof text !== "string") fail("the lockfile blob is missing.");
  const root = { value: null, map: new Map(), list: null };
  // open[depth] is the node whose children sit at that depth; a key without a value is pushed
  // here and must receive children on the following lines.
  const open = [root];
  let pending = null;

  const lines = text.split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const lineNumber = index + 1;
    if (line === "") continue;
    if (!PRINTABLE_ASCII.test(line)) {
      fail(`line ${lineNumber}: unsupported character.`);
    }

    const indent = line.length - line.trimStart().length;
    const content = line.slice(indent);
    if (content === "" || indent % 2 !== 0) {
      fail(`line ${lineNumber}: unsupported indentation.`);
    }
    const depth = indent / 2;
    if (depth > open.length - 1) {
      fail(`line ${lineNumber}: unexpected indentation.`);
    }
    if (pending !== null && depth !== open.length - 1) {
      fail(`line ${lineNumber}: the previous key has no value.`);
    }
    pending = null;
    open.length = depth + 1;
    const parent = open[depth];

    if (content.startsWith("- ")) {
      if (parent.map !== null && parent.map.size > 0) {
        fail(`line ${lineNumber}: list item inside a mapping.`);
      }
      if (parent === root) fail(`line ${lineNumber}: list at the top level.`);
      const item = content.slice(2);
      validateScalar(item, lineNumber);
      parent.map = null;
      parent.list ??= [];
      parent.list.push(item);
      continue;
    }

    if (parent.list !== null) {
      fail(`line ${lineNumber}: mapping key inside a list.`);
    }
    const { key, value } = splitKey(content, lineNumber);
    if (parent.map.has(key)) {
      fail(`line ${lineNumber}: duplicate key '${key}'.`);
    }
    const node =
      value === null
        ? { value: null, map: new Map(), list: null }
        : { value, map: null, list: null };
    parent.map.set(key, node);
    if (value === null) {
      open.push(node);
      pending = node;
    }
  }
  if (pending !== null) fail("the last key has no value.");

  return root;
}

function serialize(node) {
  if (node === undefined) return "undefined";
  if (node.value !== null) return JSON.stringify(node.value);
  if (node.list !== null) return JSON.stringify(node.list);
  return `{${[...node.map]
    .map(([key, child]) => `${JSON.stringify(key)}:${serialize(child)}`)
    .join(",")}}`;
}

function sameNode(left, right) {
  return serialize(left) === serialize(right);
}

function unquote(value) {
  return value.startsWith("'") ? value.slice(1, -1) : value;
}

function requireMap(node, description) {
  if (!node || node.map === null) fail(`${description} is not a mapping.`);
  return node.map;
}

function requireSameKeys(base, head, description) {
  const added = [...head.keys()].filter((key) => !base.has(key));
  const removed = [...base.keys()].filter((key) => !head.has(key));
  if (added.length > 0 || removed.length > 0) {
    fail(
      `${description} must keep the same entries (added: ${
        added.join(", ") || "none"
      }; removed: ${removed.join(", ") || "none"}).`
    );
  }
}

function parseManifest(text, description) {
  if (typeof text !== "string") fail(`${description} is missing.`);
  let manifest;
  try {
    manifest = JSON.parse(text);
  } catch {
    fail(`${description} is not valid JSON.`);
  }
  if (manifest === null || typeof manifest !== "object" || Array.isArray(manifest)) {
    fail(`${description} is not a JSON object.`);
  }

  const fields = new Map();
  for (const field of DEPENDENCY_FIELDS) {
    const specifiers = new Map();
    const value = Object.hasOwn(manifest, field) ? manifest[field] : {};
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      fail(`${description}: '${field}' is not an object.`);
    }
    for (const [name, specifier] of Object.entries(value)) {
      if (typeof specifier !== "string") {
        fail(`${description}: '${field}.${name}' is not a string.`);
      }
      specifiers.set(name, specifier);
    }
    fields.set(field, specifiers);
  }
  return fields;
}

function changedDependencyNames(baseManifest, headManifest) {
  const names = new Set();
  for (const field of DEPENDENCY_FIELDS) {
    const base = baseManifest.get(field);
    const head = headManifest.get(field);
    for (const name of new Set([...base.keys(), ...head.keys()])) {
      if (base.get(name) !== head.get(name)) names.add(name);
    }
  }
  return names;
}

function stripPeerSuffix(snapshotKey) {
  const start = snapshotKey.indexOf("(");
  return start === -1 ? snapshotKey : snapshotKey.slice(0, start);
}

function verifyDocsImporter({ base, head, headManifest, changedNames }) {
  const baseMap = requireMap(base, `importer '${SITE_IMPORTER}' on the base`);
  const headMap = requireMap(head, `importer '${SITE_IMPORTER}' on the head`);
  const references = [];

  for (const key of new Set([...baseMap.keys(), ...headMap.keys()])) {
    if (
      !DEPENDENCY_FIELDS.includes(key) &&
      !sameNode(baseMap.get(key), headMap.get(key))
    ) {
      fail(`importer '${SITE_IMPORTER}' changed '${key}'.`);
    }
  }

  for (const field of DEPENDENCY_FIELDS) {
    const baseEntries = baseMap.has(field)
      ? requireMap(baseMap.get(field), `'${SITE_IMPORTER}' ${field}`)
      : new Map();
    const headEntries = headMap.has(field)
      ? requireMap(headMap.get(field), `'${SITE_IMPORTER}' ${field}`)
      : new Map();

    for (const name of new Set([...baseEntries.keys(), ...headEntries.keys()])) {
      if (
        !changedNames.has(name) &&
        !sameNode(baseEntries.get(name), headEntries.get(name))
      ) {
        fail(
          `importer '${SITE_IMPORTER}' changed ${field} '${name}', but ${SITE_MANIFEST_PATH} did not change that dependency.`
        );
      }
    }

    for (const name of changedNames) {
      const expected = headManifest.get(field).get(name);
      const entry = headEntries.get(name);
      if (entry === undefined) {
        if (expected !== undefined) {
          fail(
            `importer '${SITE_IMPORTER}' has no ${field} entry for '${name}'.`
          );
        }
        continue;
      }
      const entryMap = requireMap(entry, `'${SITE_IMPORTER}' ${field} '${name}'`);
      const specifier = entryMap.get("specifier")?.value;
      const version = entryMap.get("version")?.value;
      if (
        entryMap.size !== 2 ||
        typeof specifier !== "string" ||
        typeof version !== "string"
      ) {
        fail(
          `importer '${SITE_IMPORTER}' ${field} '${name}' must have exactly a specifier and a version.`
        );
      }
      if (expected === undefined || unquote(specifier) !== expected) {
        fail(
          `importer '${SITE_IMPORTER}' ${field} '${name}' has specifier ${specifier}, but ${SITE_MANIFEST_PATH} declares ${
            expected === undefined ? "nothing" : `'${expected}'`
          }.`
        );
      }
      references.push([name, version]);
    }
  }

  return references;
}

function verifyAddedPackages({ baseLock, headLock, references }) {
  const basePackages = requireMap(baseLock.get("packages"), "'packages' on the base");
  const headPackages = requireMap(headLock.get("packages"), "'packages' on the head");
  const baseSnapshots = requireMap(baseLock.get("snapshots"), "'snapshots' on the base");
  const headSnapshots = requireMap(headLock.get("snapshots"), "'snapshots' on the head");

  for (const [section, base, head] of [
    ["packages", basePackages, headPackages],
    ["snapshots", baseSnapshots, headSnapshots],
  ]) {
    for (const [key, node] of base) {
      if (!head.has(key)) fail(`${section} entry '${key}' was removed.`);
      if (!sameNode(node, head.get(key))) {
        fail(`${section} entry '${key}' was modified.`);
      }
    }
  }

  const addedSnapshots = new Set(
    [...headSnapshots.keys()].filter((key) => !baseSnapshots.has(key))
  );
  const addedPackages = [...headPackages.keys()].filter(
    (key) => !basePackages.has(key)
  );

  // Walk only through added snapshots: existing ones are byte-identical to the base, so they can
  // only reference entries that already existed.
  const reached = new Set();
  const queue = [...references];
  while (queue.length > 0) {
    const [name, rawVersion] = queue.pop();
    const version = unquote(rawVersion);
    const key = [`${name}@${version}`, version].find((candidate) =>
      addedSnapshots.has(candidate)
    );
    if (key === undefined || reached.has(key)) continue;
    reached.add(key);
    const snapshot = headSnapshots.get(key);
    if (snapshot.map === null) continue;
    for (const field of ["dependencies", "optionalDependencies"]) {
      const dependencies = snapshot.map.get(field);
      if (dependencies === undefined) continue;
      for (const [dependencyName, node] of requireMap(
        dependencies,
        `snapshot '${key}' ${field}`
      )) {
        if (node.value === null) {
          fail(`snapshot '${key}' ${field} '${dependencyName}' is not a version.`);
        }
        queue.push([dependencyName, node.value]);
      }
    }
  }

  const unreachable = [...addedSnapshots].filter((key) => !reached.has(key));
  if (unreachable.length > 0) {
    fail(
      `added snapshots are not required by the changed '${SITE_IMPORTER}' dependencies: ${unreachable.join(
        ", "
      )}.`
    );
  }

  const neededPackages = new Set([...addedSnapshots].map(stripPeerSuffix));
  for (const key of neededPackages) {
    if (!headPackages.has(key)) {
      fail(`added snapshot package '${key}' has no 'packages' entry.`);
    }
  }
  for (const key of addedPackages) {
    if (!neededPackages.has(key)) {
      fail(`added package '${key}' has no added snapshot that needs it.`);
    }
    const resolution = headPackages.get(key).map?.get("resolution")?.value;
    if (typeof resolution !== "string" || !REGISTRY_RESOLUTION.test(resolution)) {
      fail(
        `added package '${key}' must resolve from the registry with only a sha512 integrity.`
      );
    }
  }

  return { addedPackages, addedSnapshots: [...addedSnapshots] };
}

function verifySiteLockfileChange({ changedPaths, lockfileChange }) {
  if (!changedPaths.includes(SITE_MANIFEST_PATH)) {
    fail(`${SITE_MANIFEST_PATH} did not change.`);
  }
  if (lockfileChange === null || typeof lockfileChange !== "object") {
    fail("the base and head lockfile data were not provided.");
  }

  const baseManifest = parseManifest(
    lockfileChange.baseManifest,
    `${SITE_MANIFEST_PATH} on the base`
  );
  const headManifest = parseManifest(
    lockfileChange.headManifest,
    `${SITE_MANIFEST_PATH} on the head`
  );
  const changedNames = changedDependencyNames(baseManifest, headManifest);
  if (changedNames.size === 0) {
    fail(`${SITE_MANIFEST_PATH} did not change any dependency.`);
  }

  let baseLock;
  let headLock;
  try {
    baseLock = parsePnpmLockfile(lockfileChange.baseLockfile).map;
  } catch (error) {
    fail(`base ${SITE_LOCKFILE_PATH}: ${error.message}`);
  }
  try {
    headLock = parsePnpmLockfile(lockfileChange.headLockfile).map;
  } catch (error) {
    fail(`head ${SITE_LOCKFILE_PATH}: ${error.message}`);
  }

  requireSameKeys(baseLock, headLock, "The lockfile's top-level sections");
  for (const lock of [baseLock, headLock]) {
    if (lock.get("lockfileVersion")?.value !== SUPPORTED_LOCKFILE_VERSION) {
      fail(`only lockfileVersion ${SUPPORTED_LOCKFILE_VERSION} is supported.`);
    }
  }
  for (const [section, node] of baseLock) {
    if (
      !["importers", "packages", "snapshots"].includes(section) &&
      !sameNode(node, headLock.get(section))
    ) {
      fail(`lockfile section '${section}' changed.`);
    }
  }

  const baseImporters = requireMap(baseLock.get("importers"), "'importers' on the base");
  const headImporters = requireMap(headLock.get("importers"), "'importers' on the head");
  requireSameKeys(baseImporters, headImporters, "The lockfile's importers");
  for (const [importer, node] of baseImporters) {
    if (importer !== SITE_IMPORTER && !sameNode(node, headImporters.get(importer))) {
      fail(`importer '${importer}' changed.`);
    }
  }

  const references = verifyDocsImporter({
    base: baseImporters.get(SITE_IMPORTER),
    head: headImporters.get(SITE_IMPORTER),
    headManifest,
    changedNames,
  });
  const added = verifyAddedPackages({ baseLock, headLock, references });

  return { changedDependencies: [...changedNames].sort(), ...added };
}

/**
 * Decides whether a web-only change may include `pnpm-lock.yaml`.
 *
 * `changedPaths` is the complete diff. `lockfileChange` carries four blobs read from the candidate
 * repository as text, each `null` when the file does not exist on that side:
 * `{ baseLockfile, headLockfile, baseManifest, headManifest }`, where the manifest is
 * `apps/docs/package.json`.
 *
 * Returns `null` when the lockfile is untouched or the change is accepted, otherwise the reason
 * it is rejected. Accepted means all of:
 * - `apps/docs/package.json` changed at least one entry of `dependencies`, `devDependencies`, or
 *   `optionalDependencies`;
 * - in the lockfile, every top-level section other than `importers`, `packages`, and `snapshots`
 *   is unchanged, and so is every importer other than `apps/docs`;
 * - the `apps/docs` importer differs only in the entries of the dependencies the manifest
 *   changed, and each such entry's specifier is the one the head manifest declares;
 * - no `packages` or `snapshots` entry was removed or modified;
 * - every added snapshot is reachable from those changed importer entries, and every added
 *   package belongs to an added snapshot and resolves from the registry by sha512 integrity.
 */
export function siteLockfileViolation({ changedPaths, lockfileChange }) {
  if (!changedPaths.includes(SITE_LOCKFILE_PATH)) return null;
  try {
    verifySiteLockfileChange({ changedPaths, lockfileChange });
    return null;
  } catch (error) {
    if (!(error instanceof SiteLockfileError)) throw error;
    return `A site/* change may touch ${SITE_LOCKFILE_PATH} only as the result of a dependency change in ${SITE_MANIFEST_PATH}: ${error.message}`;
  }
}
