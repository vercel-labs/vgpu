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

const SUPPORTED_LOCKFILE_VERSION = "9.0";
const DEPENDENCY_FIELDS = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
];
const ADDED_PACKAGE_FIELDS = new Set([
  "resolution",
  "engines",
  "cpu",
  "os",
  "libc",
  "hasBin",
  "deprecated",
  "peerDependencies",
  "peerDependenciesMeta",
]);
const ADDED_SNAPSHOT_FIELDS = new Set([
  "dependencies",
  "optionalDependencies",
  "transitivePeerDependencies",
  "optional",
]);

const PRINTABLE_ASCII = /^[\x20-\x7e]*$/;
const QUOTED_SCALAR = /^'([^']*)'$/;
// A plain (unquoted) scalar: starts with a character that is not a YAML indicator and contains
// nothing that would end it or start a comment. Flow collections also exclude their separators.
const PLAIN_SCALAR = /^[A-Za-z0-9_./^~](?:[^#:]|:(?! |$)|(?<! )#)*(?<![ :])$/;
const FLOW_PLAIN_SCALAR =
  /^[A-Za-z0-9_./^~](?:[^,[\]{}'"#:]|:(?! |$))*(?<![ :])$/;
const PLAIN_KEY = /^[A-Za-z0-9_./^~][^\s,[\]{}'"#]*(?<!:)$/;
const FLOW_KEY = /^[A-Za-z][A-Za-z0-9_-]*$/;
// Unquoted text a YAML parser does not read as a string: null, booleans, integers, floats, and
// timestamps, in every spelling of YAML 1.1 and 1.2. It is deliberately a superset, so anything
// this reader calls a string is a string to pnpm's parser too.
const NON_STRING_PLAIN_SCALAR =
  /^(?:~|null|true|false|yes|no|on|off|y|n|[-+]?(?:0b[01_]+|0o?[0-7_]+|0x[0-9a-f_]+|[0-9][0-9_]*(?::[0-9_]+)*(?:\.[0-9_]*)?(?:e[-+]?[0-9]+)?|\.[0-9_]+(?:e[-+]?[0-9]+)?|\.inf)|\.nan|[0-9]{4}-[0-9]{1,2}-[0-9]{1,2}(?:[t ].*)?)$/i;

const PACKAGE_NAME = "(?:@[a-z0-9][a-z0-9._-]*/)?[a-z0-9][a-z0-9._-]*";
const PACKAGE_VERSION = "[0-9]+\\.[0-9]+\\.[0-9]+(?:-[0-9A-Za-z.-]+)?";
const NAME_PATTERN = new RegExp(`^${PACKAGE_NAME}$`);
const VERSION_PATTERN = new RegExp(`^${PACKAGE_VERSION}$`);
const NAME_AT_VERSION_PREFIX = new RegExp(
  `^${PACKAGE_NAME}@${PACKAGE_VERSION}`
);
const RELEASE_VERSION = /^([0-9]+)\.([0-9]+)\.([0-9]+)$/;
const SHA512_INTEGRITY = /^sha512-([A-Za-z0-9+/]{86}==)$/;

class SiteLockfileError extends Error {}

function fail(message) {
  throw new SiteLockfileError(message);
}

/** Returns whether a changed path is one the web-only lane can ever accept. */
export function isSiteLanePath(path) {
  return path.startsWith("apps/docs/") || path === SITE_LOCKFILE_PATH;
}

function scalarNode(token, lineNumber, plainPattern = PLAIN_SCALAR) {
  const quoted = QUOTED_SCALAR.exec(token);
  if (quoted) return { kind: "scalar", text: quoted[1], isString: true };
  if (!plainPattern.test(token)) {
    fail(`line ${lineNumber}: unsupported value syntax.`);
  }
  return {
    kind: "scalar",
    text: token,
    isString: !NON_STRING_PLAIN_SCALAR.test(token),
  };
}

// Splits the inside of a one-line flow collection on ", ", keeping quoted scalars whole.
function flowItems(inner, lineNumber) {
  if (inner === "") return [];
  const items = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < inner.length; index += 1) {
    const character = inner[index];
    if (character === "'") quoted = !quoted;
    if (!quoted && character === "," && inner[index + 1] === " ") {
      items.push(current);
      current = "";
      index += 1;
    } else {
      current += character;
    }
  }
  if (quoted) fail(`line ${lineNumber}: unsupported value syntax.`);
  items.push(current);
  return items;
}

function valueNode(token, lineNumber) {
  if (token.startsWith("{")) {
    if (!token.endsWith("}")) fail(`line ${lineNumber}: unsupported value syntax.`);
    const map = new Map();
    for (const item of flowItems(token.slice(1, -1), lineNumber)) {
      const separator = item.indexOf(": ");
      const key = item.slice(0, separator);
      if (separator === -1 || !FLOW_KEY.test(key) || map.has(key)) {
        fail(`line ${lineNumber}: unsupported value syntax.`);
      }
      map.set(
        key,
        scalarNode(item.slice(separator + 2), lineNumber, FLOW_PLAIN_SCALAR)
      );
    }
    return { kind: "map", map };
  }
  if (token.startsWith("[")) {
    if (!token.endsWith("]")) fail(`line ${lineNumber}: unsupported value syntax.`);
    return {
      kind: "list",
      items: flowItems(token.slice(1, -1), lineNumber).map((item) =>
        scalarNode(item, lineNumber, FLOW_PLAIN_SCALAR)
      ),
    };
  }
  return scalarNode(token, lineNumber);
}

function splitKey(content, lineNumber) {
  let keyToken;
  let rest;
  if (content.startsWith("'")) {
    const end = content.indexOf("'", 1);
    if (end === -1) fail(`line ${lineNumber}: expected 'key:'.`);
    keyToken = content.slice(0, end + 1);
    rest = content.slice(end + 1);
  } else {
    const separator = content.indexOf(": ");
    const end =
      separator !== -1
        ? separator
        : content.endsWith(":")
        ? content.length - 1
        : -1;
    if (end === -1) fail(`line ${lineNumber}: expected 'key:'.`);
    keyToken = content.slice(0, end);
    rest = content.slice(end);
  }

  const key = scalarNode(keyToken, lineNumber, PLAIN_KEY);
  if (!key.isString || key.text === "") {
    fail(`line ${lineNumber}: unsupported key syntax.`);
  }
  if (rest === ":") return { key: key.text, value: null };
  if (!rest.startsWith(": ")) fail(`line ${lineNumber}: expected 'key:'.`);
  return { key: key.text, value: valueNode(rest.slice(2), lineNumber) };
}

/**
 * Reads a pnpm lockfile into nested nodes of three kinds:
 * - `{ kind: "map", map }`, a `Map` from key (always a string) to node;
 * - `{ kind: "list", items }`, an array of scalar nodes;
 * - `{ kind: "scalar", text, isString }`, where `'1.0'` and `abc` are strings and unquoted
 *   `1.0`, `true`, or `null` are not.
 *
 * Only what pnpm writes is accepted: two-space block mappings, block lists of scalars, one-line
 * flow mappings and lists of scalars, single-quoted scalars without escapes, and plain scalars.
 * Everything else is an error: tabs, comments, anchors, aliases, tags, merge keys, block scalars,
 * double quotes, multi-line values, document markers, odd indentation, duplicate keys, keys that
 * are not strings, and keys with neither a value nor children.
 */
export function parsePnpmLockfile(text) {
  if (typeof text !== "string") fail("the lockfile blob is missing.");
  const root = { kind: "map", map: new Map() };
  // open[depth] is the node whose children sit at that depth. A key without a value is pushed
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
    const firstChild = pending !== null;
    pending = null;
    open.length = depth + 1;
    const parent = open[depth];

    if (content.startsWith("- ")) {
      if (parent === root || (parent.kind === "map" && !firstChild)) {
        fail(`line ${lineNumber}: list item outside a list.`);
      }
      if (firstChild) {
        parent.kind = "list";
        parent.items = [];
        delete parent.map;
      }
      parent.items.push(scalarNode(content.slice(2), lineNumber));
      continue;
    }

    if (parent.kind !== "map") {
      fail(`line ${lineNumber}: mapping key inside a list.`);
    }
    const { key, value } = splitKey(content, lineNumber);
    if (parent.map.has(key)) {
      fail(`line ${lineNumber}: duplicate key '${key}'.`);
    }
    const node = value ?? { kind: "map", map: new Map() };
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
  if (node.kind === "scalar") {
    return `${node.isString ? "s" : "v"}${JSON.stringify(node.text)}`;
  }
  if (node.kind === "list") return `[${node.items.map(serialize).join(",")}]`;
  return `{${[...node.map]
    .map(([key, child]) => `${JSON.stringify(key)}:${serialize(child)}`)
    .join(",")}}`;
}

function sameNode(left, right) {
  return serialize(left) === serialize(right);
}

function requireMap(node, description) {
  if (node?.kind !== "map") fail(`${description} is not a mapping.`);
  return node.map;
}

function requireString(node, description) {
  if (node?.kind !== "scalar" || !node.isString) {
    fail(`${description} is not a string.`);
  }
  return node.text;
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

// Consumes the peer suffix of a dependency path, `(name@version(...))(...)`, starting at `index`.
// Returns the index after it, or -1 when the text is not in pnpm's canonical form.
function peerSuffixEnd(text, index) {
  let position = index;
  while (text[position] === "(") {
    const identity = NAME_AT_VERSION_PREFIX.exec(text.slice(position + 1));
    if (!identity) return -1;
    position = peerSuffixEnd(text, position + 1 + identity[0].length);
    if (position === -1 || text[position] !== ")") return -1;
    position += 1;
  }
  return position;
}

// Splits `1.2.3(peer@1.0.0)` into its version and peer suffix, or returns null when it is not a
// registry version in canonical form (a link, file, tarball, git, alias, or patched reference).
function parseVersionReference(reference) {
  const start = reference.indexOf("(");
  const version = start === -1 ? reference : reference.slice(0, start);
  if (!VERSION_PATTERN.test(version)) return null;
  if (start !== -1 && peerSuffixEnd(reference, start) !== reference.length) {
    return null;
  }
  return { version };
}

function compareRelease(left, right) {
  for (let index = 1; index <= 3; index += 1) {
    const difference = Number(left[index]) - Number(right[index]);
    if (difference !== 0) return difference;
  }
  return 0;
}

// Supports the three specifier forms whose meaning can be checked without a semver library: an
// exact version, `^x.y.z`, and `~x.y.z`. Any other form is unsupported and returns null.
function specifierAccepts(specifier, version) {
  if (VERSION_PATTERN.test(specifier)) return specifier === version;
  const floor = RELEASE_VERSION.exec(specifier.slice(1));
  if (!["^", "~"].includes(specifier[0]) || !floor) return null;
  const resolved = RELEASE_VERSION.exec(version);
  if (!resolved || compareRelease(resolved, floor) < 0) return false;
  const fixed =
    specifier[0] === "~" ? 2 : floor[1] !== "0" ? 1 : floor[2] !== "0" ? 2 : 3;
  for (let index = 1; index <= fixed; index += 1) {
    if (resolved[index] !== floor[index]) return false;
  }
  return true;
}

// The directory pnpm 9 installs a dependency path into, before it shortens long names with a hash
// of this same text (`depPathToFilename`). Two paths with the same name share one install
// location, so an added entry must never collide with another one.
function virtualStoreName(dependencyPath) {
  const unescaped = dependencyPath.startsWith("file:")
    ? dependencyPath.replace(":", "+")
    : dependencyPath.startsWith("/")
    ? dependencyPath.slice(1)
    : dependencyPath;
  const name = unescaped.replace(/[\\/:*?"<>|]/g, "+");
  return name.includes("(")
    ? name.replace(/\)$/, "").replace(/(\)\()|\(|\)/g, "_")
    : name;
}

function normalizeImporterPath(importer, link) {
  const segments = importer === "." ? [] : importer.split("/");
  for (const segment of link.split("/")) {
    if (segment === "..") segments.pop();
    else if (segment !== "." && segment !== "") segments.push(segment);
  }
  return segments.join("/");
}

// Another workspace that links the docs app would see its dependencies change while its own
// importer stays byte-identical, so the exception is not available in that topology.
function rejectLinksToDocs(importers) {
  for (const [importer, node] of importers) {
    if (importer === SITE_IMPORTER) continue;
    for (const [field, entries] of requireMap(node, `importer '${importer}'`)) {
      if (entries.kind !== "map") continue;
      for (const [name, entry] of entries.map) {
        const version = entry.kind === "map" ? entry.map.get("version") : entry;
        if (
          version?.kind === "scalar" &&
          /^(?:link|file|workspace):/.test(version.text) &&
          normalizeImporterPath(
            importer,
            version.text.slice(version.text.indexOf(":") + 1)
          ) === SITE_IMPORTER
        ) {
          fail(
            `importer '${importer}' links '${SITE_IMPORTER}' through ${field} '${name}', so a docs dependency change also changes that workspace.`
          );
        }
      }
    }
  }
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
      const description = `importer '${SITE_IMPORTER}' ${field} '${name}'`;
      if (entry === undefined) {
        if (expected !== undefined) fail(`${description} is missing.`);
        continue;
      }
      const entryMap = requireMap(entry, description);
      if (
        entryMap.size !== 2 ||
        !entryMap.has("specifier") ||
        !entryMap.has("version")
      ) {
        fail(`${description} must have exactly a specifier and a version.`);
      }
      const specifier = requireString(
        entryMap.get("specifier"),
        `${description} specifier`
      );
      const version = requireString(
        entryMap.get("version"),
        `${description} version`
      );
      if (specifier !== expected) {
        fail(
          `${description} has specifier '${specifier}', but ${SITE_MANIFEST_PATH} declares ${
            expected === undefined ? "nothing" : `'${expected}'`
          }.`
        );
      }
      const reference = NAME_PATTERN.test(name)
        ? parseVersionReference(version)
        : null;
      const accepted =
        reference === null
          ? null
          : specifierAccepts(specifier, reference.version);
      if (accepted === null) {
        fail(
          `${description} ('${specifier}' resolved to '${version}') is not a registry dependency with an exact, ^ or ~ version; land it through canary.`
        );
      }
      if (!accepted) {
        fail(
          `${description} resolves to ${reference.version}, which '${specifier}' does not accept.`
        );
      }
      references.push({ from: description, key: `${name}@${version}` });
    }
  }

  return references;
}

function verifyAddedPackage(key, node) {
  const description = `added package '${key}'`;
  if (!NAME_AT_VERSION_PREFIX.test(key) || NAME_AT_VERSION_PREFIX.exec(key)[0] !== key) {
    fail(`${description} is not a registry 'name@version' entry.`);
  }
  const fields = requireMap(node, description);
  for (const field of fields.keys()) {
    if (!ADDED_PACKAGE_FIELDS.has(field)) {
      fail(`${description} has unsupported field '${field}'.`);
    }
  }
  const resolution = fields.get("resolution");
  const integrity =
    resolution?.kind === "map" && resolution.map.size === 1
      ? resolution.map.get("integrity")
      : undefined;
  const digest =
    integrity?.kind === "scalar" && integrity.isString
      ? SHA512_INTEGRITY.exec(integrity.text)?.[1]
      : undefined;
  const bytes = digest === undefined ? null : Buffer.from(digest, "base64");
  if (bytes === null || bytes.length !== 64 || bytes.toString("base64") !== digest) {
    fail(
      `${description} must resolve from the registry with only a sha512 integrity.`
    );
  }
}

// Returns the dependency paths an added snapshot points to. pnpm lays the package record over the
// snapshot when it builds its graph, so the two field sets are kept apart: a package record may
// not carry dependencies and a snapshot may carry nothing else.
function addedSnapshotEdges(key, node) {
  const description = `added snapshot '${key}'`;
  const identity = NAME_AT_VERSION_PREFIX.exec(key);
  if (!identity || peerSuffixEnd(key, identity[0].length) !== key.length) {
    fail(`${description} is not a registry 'name@version(peers)' entry.`);
  }
  const fields = requireMap(node, description);
  const edges = [];
  for (const [field, value] of fields) {
    if (!ADDED_SNAPSHOT_FIELDS.has(field)) {
      fail(`${description} has unsupported field '${field}'.`);
    }
    if (field === "optional") {
      if (value.kind !== "scalar" || value.isString || value.text !== "true") {
        fail(`${description} has an unsupported 'optional' value.`);
      }
    } else if (field === "transitivePeerDependencies") {
      if (value.kind !== "list") fail(`${description} ${field} is not a list.`);
      value.items.forEach((item) => requireString(item, `${description} ${field}`));
    } else {
      for (const [name, version] of requireMap(value, `${description} ${field}`)) {
        const from = `${description} ${field} '${name}'`;
        const reference = requireString(version, from);
        if (!NAME_PATTERN.test(name) || parseVersionReference(reference) === null) {
          fail(`${from} is not a registry version; land it through canary.`);
        }
        edges.push({ from, key: `${name}@${reference}` });
      }
    }
  }
  return edges;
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

  const addedSnapshots = new Map(
    [...headSnapshots]
      .filter(([key]) => !baseSnapshots.has(key))
      .map(([key, node]) => [key, addedSnapshotEdges(key, node)])
  );
  const addedPackages = [...headPackages.keys()].filter(
    (key) => !basePackages.has(key)
  );

  const installLocations = new Map();
  for (const key of headSnapshots.keys()) {
    const location = virtualStoreName(key);
    const other = installLocations.get(location);
    if (other !== undefined && (addedSnapshots.has(key) || addedSnapshots.has(other))) {
      fail(
        `snapshots '${other}' and '${key}' install into the same location '${location}'.`
      );
    }
    installLocations.set(location, key);
  }

  // Every new edge must point at a snapshot that exists. Only added snapshots are expanded:
  // existing ones are identical to the base, so they reach nothing new.
  const reached = new Set();
  const queue = [...references];
  while (queue.length > 0) {
    const { from, key } = queue.pop();
    if (!headSnapshots.has(key)) {
      fail(`${from} points to '${key}', which has no snapshot.`);
    }
    if (!addedSnapshots.has(key) || reached.has(key)) continue;
    reached.add(key);
    queue.push(...addedSnapshots.get(key));
  }

  const unreachable = [...addedSnapshots.keys()].filter((key) => !reached.has(key));
  if (unreachable.length > 0) {
    fail(
      `added snapshots are not required by the changed '${SITE_IMPORTER}' dependencies: ${unreachable.join(
        ", "
      )}.`
    );
  }

  const neededPackages = new Set(
    [...addedSnapshots.keys()].map((key) => NAME_AT_VERSION_PREFIX.exec(key)[0])
  );
  for (const key of neededPackages) {
    if (!headPackages.has(key)) {
      fail(`added snapshot package '${key}' has no 'packages' entry.`);
    }
  }
  for (const key of addedPackages) {
    if (!neededPackages.has(key)) {
      fail(`added package '${key}' has no added snapshot that needs it.`);
    }
    verifyAddedPackage(key, headPackages.get(key));
  }

  return { addedPackages, addedSnapshots: [...addedSnapshots.keys()] };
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
    if (!(error instanceof SiteLockfileError)) throw error;
    fail(`base ${SITE_LOCKFILE_PATH}: ${error.message}`);
  }
  try {
    headLock = parsePnpmLockfile(lockfileChange.headLockfile).map;
  } catch (error) {
    if (!(error instanceof SiteLockfileError)) throw error;
    fail(`head ${SITE_LOCKFILE_PATH}: ${error.message}`);
  }

  requireSameKeys(baseLock, headLock, "The lockfile's top-level sections");
  for (const lock of [baseLock, headLock]) {
    const version = lock.get("lockfileVersion");
    if (
      version?.kind !== "scalar" ||
      !version.isString ||
      version.text !== SUPPORTED_LOCKFILE_VERSION
    ) {
      fail(`only lockfileVersion '${SUPPORTED_LOCKFILE_VERSION}' is supported.`);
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
  rejectLinksToDocs(headImporters);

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
 *   is unchanged, and so is every importer other than `apps/docs`, none of which links it;
 * - the `apps/docs` importer differs only in the entries of the dependencies the manifest
 *   changed; each such entry records the specifier the head manifest declares (an exact version,
 *   `^x.y.z`, or `~x.y.z`) and a registry version that specifier accepts;
 * - no `packages` or `snapshots` entry was removed or modified;
 * - every added snapshot is a registry `name@version(peers)` entry that holds only dependency
 *   fields, is reachable from those changed importer entries, points only at snapshots that
 *   exist, and installs into a location no other snapshot uses;
 * - every added package belongs to an added snapshot, holds no dependency fields, and resolves
 *   from the registry with only a 64-byte sha512 integrity.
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
