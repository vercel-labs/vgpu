// The CI synchronization lane (`ci-sync/<name>` into `main`) brings workflow files that already
// exist on `canary` to `main` without a library release. It is a synchronization, not an authoring
// lane: it may change only files under `.github/workflows/`, and every file it changes must end in
// exactly the state that file has on one `canary` commit, the reference. A file the reference does
// not have may only be deleted.
//
// Everything in this file treats the candidate as data. `collectCiSync` lists Git trees with
// `git ls-tree` through a function the caller provides; nothing from the candidate is installed,
// imported, or run. A tree entry is the file mode, the object type, and the object ID, and Git
// derives the object ID from the file's bytes, so two equal entries are the same bytes with the
// same mode.

export const CI_SYNC_DIRECTORY = ".github/workflows";
export const CI_SYNC_REFERENCE_BRANCH = "canary";

const CI_SYNC_BRANCH = /^ci-sync\/.+/;
const CI_SYNC_PATH_PREFIX = `${CI_SYNC_DIRECTORY}/`;
const SHA_PATTERN = /^[0-9a-f]{40}$/;
const TREE_ENTRY = /^([0-7]{6}) (blob|commit) ([0-9a-f]{40,64})$/;

/** Returns whether a PR head branch selects the CI synchronization lane. */
export function isCiSyncBranch(headRef) {
  return typeof headRef === "string" && CI_SYNC_BRANCH.test(headRef);
}

/** Returns whether a changed path is one the CI synchronization lane can ever accept. */
export function isCiSyncLanePath(path) {
  return (
    path.startsWith(CI_SYNC_PATH_PREFIX) &&
    path.length > CI_SYNC_PATH_PREFIX.length
  );
}

/**
 * Parses a recursive, NUL-separated `git ls-tree` listing of `.github/workflows` into a map from
 * each file path to its `<mode> <type> <object ID>` entry. Returns null when the output is not a listing of
 * that directory, so a caller can never mistake unreadable data for an empty directory.
 */
export function parseCiSyncTree(output) {
  if (typeof output !== "string") return null;
  const entries = new Map();
  for (const record of output.split("\0")) {
    if (record === "") continue;
    const separator = record.indexOf("\t");
    if (separator === -1) return null;
    const entry = record.slice(0, separator);
    const path = record.slice(separator + 1);
    if (
      !TREE_ENTRY.test(entry) ||
      !isCiSyncLanePath(path) ||
      entries.has(path)
    ) {
      return null;
    }
    entries.set(path, entry);
  }
  return entries;
}

const REGULAR_FILE_ENTRY = /^100(?:644|755) blob /;
const GITHUB_DIRECTORY = ".github";
const utf8 = new TextDecoder("utf-8", { fatal: true });

// Git paths are bytes. Two different byte sequences that are not valid UTF-8 can decode to the
// same text, so a listing that is not valid UTF-8 is unreadable instead of approximately read.
function listingText(output) {
  if (!(output instanceof Uint8Array)) return null;
  try {
    return utf8.decode(output);
  } catch {
    return null;
  }
}

// One directory level of a commit, as text, or null. `--no-replace-objects` keeps a replace ref
// from substituting another object for the one the commit names.
function listTree(runGit, repositoryRoot, sha, extraArguments) {
  return listingText(
    runGit(repositoryRoot, [
      "--no-replace-objects",
      "ls-tree",
      "-z",
      "--full-tree",
      ...extraArguments,
    ])
  );
}

// Every tree entry of a commit that is outside `.github/workflows`, without descending: the root
// entries except the `.github` directory, then the `.github` entries except its `workflows`
// directory. Two commits with the same text here differ only inside `.github/workflows`, which
// also covers a change a file diff does not show, such as an added empty directory entry.
function outsideEntries(runGit, repositoryRoot, sha) {
  const root = listTree(runGit, repositoryRoot, sha, [sha]);
  if (root === null) return null;
  const isDirectory = (record, path) =>
    record.startsWith("040000 tree ") && record.endsWith(`\t${path}`);
  const rootRecords = root.split("\0").filter(Boolean);
  if (!rootRecords.some((record) => isDirectory(record, GITHUB_DIRECTORY))) {
    return rootRecords.join("\n");
  }
  const github = listTree(runGit, repositoryRoot, sha, [
    sha,
    "--",
    `${GITHUB_DIRECTORY}/`,
  ]);
  if (github === null) return null;
  return [
    ...rootRecords.filter((record) => !isDirectory(record, GITHUB_DIRECTORY)),
    ...github
      .split("\0")
      .filter(Boolean)
      .filter((record) => !isDirectory(record, CI_SYNC_DIRECTORY)),
  ].join("\n");
}

/**
 * Reads from Git everything `ciSyncViolation` needs, or returns null when any of it cannot be read
 * exactly. `runGit(repositoryRoot, arguments)` runs `git -C <repositoryRoot> <arguments>` and
 * returns its standard output as bytes, or null when the command fails.
 *
 * `baseSha` is the main commit the change applies to and `candidateSha` the commit entering main,
 * both in `candidateRoot`. `referenceSha` is the canary commit, read from `referenceRoot`.
 */
export function collectCiSync({
  runGit,
  candidateRoot,
  baseSha,
  candidateSha,
  referenceRoot,
  referenceSha,
}) {
  const workflows = (repositoryRoot, sha) =>
    parseCiSyncTree(
      listTree(runGit, repositoryRoot, sha, [
        "-r",
        sha,
        "--",
        CI_SYNC_DIRECTORY,
      ])
    );
  // The callers compute the changed paths with this same command and decode them leniently. The
  // lane accepts them only when they are exact text.
  const changedPaths = listingText(
    runGit(candidateRoot, [
      "--no-replace-objects",
      "diff",
      "--no-ext-diff",
      "--no-textconv",
      "--name-only",
      "--no-renames",
      "-z",
      baseSha,
      candidateSha,
    ])
  );
  const candidateEntries = workflows(candidateRoot, candidateSha);
  const canaryEntries = workflows(referenceRoot, referenceSha);
  const baseOutside = outsideEntries(runGit, candidateRoot, baseSha);
  const candidateOutside = outsideEntries(runGit, candidateRoot, candidateSha);
  if (
    changedPaths === null ||
    candidateEntries === null ||
    canaryEntries === null ||
    baseOutside === null ||
    candidateOutside === null
  ) {
    return null;
  }
  return {
    referenceSha,
    candidateEntries,
    canaryEntries,
    baseOutside,
    candidateOutside,
  };
}

/**
 * Returns why a set of changed paths is not a synchronization from the reference canary commit, or
 * null when every changed path is in the same state on the candidate and on that commit.
 *
 * `canarySync` is the result of `collectCiSync`. The caller passes `expectedReferenceSha`, the
 * commit the listing must come from, and may pass `currentCanarySha` to also require that the
 * reference is still the canary tip.
 */
export function ciSyncViolation({
  changedPaths,
  canarySync,
  expectedReferenceSha,
  currentCanarySha,
}) {
  if (
    canarySync === null ||
    typeof canarySync !== "object" ||
    typeof canarySync.referenceSha !== "string" ||
    !SHA_PATTERN.test(canarySync.referenceSha) ||
    canarySync.referenceSha !== expectedReferenceSha ||
    !(canarySync.candidateEntries instanceof Map) ||
    !(canarySync.canaryEntries instanceof Map) ||
    typeof canarySync.baseOutside !== "string" ||
    typeof canarySync.candidateOutside !== "string"
  ) {
    return `${CI_SYNC_DIRECTORY}/** changed, but the canary reference data were not provided.`;
  }

  if (
    currentCanarySha !== undefined &&
    currentCanarySha !== canarySync.referenceSha
  ) {
    return `canary moved after this evaluation started (policy ${canarySync.referenceSha}, current ${currentCanarySha}). A rerun keeps the old policy revision: close and reopen the PR, or push to it, to evaluate against the current canary.`;
  }

  if (canarySync.candidateOutside !== canarySync.baseOutside) {
    return `A ci-sync/* PR may change only ${CI_SYNC_DIRECTORY}/**, but a tree entry outside that directory differs from main.`;
  }

  const differences = [];
  for (const path of changedPaths) {
    const candidate = canarySync.candidateEntries.get(path) ?? null;
    const canary = canarySync.canaryEntries.get(path) ?? null;
    if (candidate === null && canary === null) continue;
    if (candidate === canary && REGULAR_FILE_ENTRY.test(candidate)) continue;
    differences.push(
      `${path} (${
        candidate === null
          ? "still exists on canary"
          : canary === null
          ? "does not exist on canary"
          : candidate !== canary
          ? "differs from canary"
          : "is not a regular file"
      })`
    );
  }
  if (differences.length === 0) return null;

  return `A ci-sync/* PR may only bring files to the state they have on canary ${
    canarySync.referenceSha
  }. Not identical: ${differences.join(", ")}`;
}
