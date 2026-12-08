// The CI synchronization lane (`ci-sync/<name>` into `main`) brings workflow files that already
// exist on `canary` to `main` without a library release. It is a synchronization, not an authoring
// lane: it may change only files under `.github/workflows/`, and every file it changes must end in
// exactly the state that file has on one `canary` commit, the reference. A file the reference does
// not have may only be deleted.
//
// Everything in this file treats the candidate as data. The callers list the workflow directory of
// two commits with `git ls-tree` and pass both listings here; nothing is checked out, installed,
// imported, or run. A tree entry is the file mode, the object type, and the object ID, and Git
// derives the object ID from the file's bytes, so two equal entries are the same bytes with the
// same mode.

export const CI_SYNC_DIRECTORY = ".github/workflows";
export const CI_SYNC_REFERENCE_BRANCH = "canary";

/** The arguments of the `git` command whose output `parseCiSyncTree` reads. */
export function ciSyncTreeArguments(sha) {
  return [
    "--no-replace-objects",
    "ls-tree",
    "-r",
    "-z",
    "--full-tree",
    sha,
    "--",
    CI_SYNC_DIRECTORY,
  ];
}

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
 * Parses the output of `git` with `ciSyncTreeArguments(<commit>)` into a map from each file
 * path to its `<mode> <type> <object ID>` entry. Returns null when the output is not a listing of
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

/**
 * Returns why a set of changed paths is not a synchronization from the reference canary commit, or
 * null when every changed path is in the same state on the candidate and on that commit.
 *
 * `canarySync` holds `referenceSha` (the canary commit), `candidateEntries` (the workflow listing
 * of the commit entering main), and `canaryEntries` (the listing of the reference). The caller
 * passes `expectedReferenceSha`, the commit the listing must come from, and may pass
 * `currentCanarySha` to also require that the reference is still the canary tip.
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
    !(canarySync.canaryEntries instanceof Map)
  ) {
    return `${CI_SYNC_DIRECTORY}/** changed, but the canary reference data were not provided.`;
  }

  if (
    currentCanarySha !== undefined &&
    currentCanarySha !== canarySync.referenceSha
  ) {
    return `canary moved after this evaluation started (policy ${canarySync.referenceSha}, current ${currentCanarySha}). A rerun keeps the old policy revision: close and reopen the PR, or push to it, to evaluate against the current canary.`;
  }

  const differences = [];
  for (const path of changedPaths) {
    const candidate = canarySync.candidateEntries.get(path) ?? null;
    const canary = canarySync.canaryEntries.get(path) ?? null;
    if (candidate === canary) continue;
    differences.push(
      `${path} (${
        candidate === null
          ? "still exists on canary"
          : canary === null
          ? "does not exist on canary"
          : "differs from canary"
      })`
    );
  }
  if (differences.length === 0) return null;

  return `A ci-sync/* PR may only bring files to the state they have on canary ${
    canarySync.referenceSha
  }. Not identical: ${differences.join(", ")}`;
}
