import { pullRegistry } from "./pull.js";
import { errorResult, usage } from "./errors.js";
import { registryHelp } from "./help.js";
import { createRegistryService } from "./service.js";
import { createRegistrySource, registryOrigin } from "./source.js";

const OPTIONS = {
  search: new Set(["examples", "primitives", "kind", "category", "uses", "limit", "cursor", "pretty"]),
  show: new Set(["full", "pretty"]),
  cat: new Set(["lines", "match", "json", "pretty"]),
  pull: new Set(["out", "dry-run", "pretty"]),
};
const VALUE_OPTIONS = new Set(["kind", "category", "uses", "limit", "cursor", "lines", "match", "out"]);
const HELP = Symbol("help");

const json = (value, pretty) => `${JSON.stringify(value, null, pretty ? 2 : 0)}\n`;

function parse(command, args) {
  const allowed = OPTIONS[command];
  const positional = [];
  const options = {};
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--") {
      positional.push(...args.slice(index + 1));
      break;
    }
    if (argument === "-h" || argument === "--help") return HELP;
    if (!argument.startsWith("-") || argument === "-") {
      positional.push(argument);
      continue;
    }
    if (!argument.startsWith("--")) throw usage(`Unknown option for registry ${command}: ${argument}`);

    const equals = argument.indexOf("=");
    const key = argument.slice(2, equals === -1 ? undefined : equals);
    if (!allowed.has(key)) throw usage(`Unknown option for registry ${command}: --${key}`);
    if (Object.hasOwn(options, key)) throw usage(`Duplicate option: --${key}`);
    if (!VALUE_OPTIONS.has(key)) {
      if (equals !== -1) throw usage(`Option --${key} does not take a value`);
      options[key] = true;
      continue;
    }

    let value;
    if (equals !== -1) {
      value = argument.slice(equals + 1);
    } else {
      value = args[index + 1];
      // A --match literal may itself begin with dashes. Anywhere else that is a forgotten value.
      if (value !== undefined && key !== "match" && value.startsWith("--")) value = undefined;
      index += 1;
    }
    if (value === undefined || value === "") throw usage(`Option --${key} requires a value`);
    options[key] = value;
  }
  return { positional, options };
}

function searchInput(positional, options) {
  const kinds = [options.kind, options.examples && "example", options.primitives && "primitive"].filter(Boolean);
  if (kinds.length > 1) throw usage("Choose only one of --examples, --primitives or --kind");
  const [kind] = kinds;
  if (kind !== undefined && !["primitive", "example"].includes(kind)) {
    throw usage("--kind must be primitive or example");
  }
  if (options.limit !== undefined && (!/^\d{1,2}$/u.test(options.limit) || +options.limit < 1 || +options.limit > 50)) {
    throw usage("--limit must be an integer from 1 to 50");
  }
  return {
    operation: "search",
    ...(positional.length > 0 ? { query: positional.join(" ") } : {}),
    ...(kind === undefined ? {} : { kind }),
    ...(options.category === undefined ? {} : { category: options.category }),
    ...(options.uses === undefined ? {} : { uses: options.uses }),
    ...(options.limit === undefined ? {} : { limit: +options.limit }),
    ...(options.cursor === undefined ? {} : { cursor: options.cursor }),
  };
}

function showInput(positional, options) {
  if (positional.length !== 1) throw usage("Usage: vgpu registry show <id> [--full] [--pretty]");
  return { operation: "show", id: positional[0], ...(options.full ? { full: true } : {}) };
}

function readInput(positional, options) {
  if (positional.length !== 2) {
    throw usage("Usage: vgpu registry cat <id> <path> [--lines <start:end> | --match <literal>] [--json] [--pretty]");
  }
  if (options.lines !== undefined && options.match !== undefined) {
    throw usage("Use either --lines or --match, not both");
  }
  if (options.lines !== undefined) {
    const range = /^([1-9]\d{0,7}):([1-9]\d{0,7})$/u.exec(options.lines);
    if (!range || +range[1] > +range[2]) {
      throw usage("--lines must be a 1-based inclusive range such as 1:20");
    }
  }
  if (options.pretty && !options.json && options.match === undefined) {
    throw usage("--pretty applies to JSON output; add --json or --match");
  }
  return {
    operation: "read",
    id: positional[0],
    path: positional[1],
    ...(options.lines === undefined ? {} : { lines: options.lines }),
    ...(options.match === undefined ? {} : { match: options.match }),
  };
}

function pullInput(positional, options) {
  if (positional.length === 0) throw usage("Usage: vgpu registry pull <id>... --out <new-directory> [--dry-run] [--pretty]");
  // Never infer a destination: both the preview and the write name the directory explicitly.
  if (options.out === undefined) throw usage("pull requires --out <new-directory>, including with --dry-run");
  return { operation: options["dry-run"] ? "plan" : "download", ids: positional, destination: options.out };
}

const INPUTS = { search: searchInput, show: showInput, cat: readInput, pull: pullInput };

export async function runRegistry(
  args,
  {
    version = "0.0.0",
    env = process.env,
    fetchImpl = fetch,
    platform = process.platform,
    createSource = createRegistrySource,
    createService = createRegistryService,
  } = {},
) {
  try {
    const [command, ...rest] = args;
    if (command === undefined || command === "help" || command === "--help" || command === "-h") {
      return { code: 0, stdout: registryHelp };
    }
    if (!Object.hasOwn(INPUTS, command)) {
      throw usage(`Unknown registry command: ${command}. Run vgpu registry --help.`);
    }
    const parsed = parse(command, rest);
    if (parsed === HELP) return { code: 0, stdout: registryHelp };
    const input = INPUTS[command](parsed.positional, parsed.options);

    const source = createSource({
      remoteSearch: command === "search",
      baseUrl: env.VGPU_REGISTRY_BASE_URL || registryOrigin(version),
      fetchImpl,
      version,
    });
    // The CLI is the user's own shell: it may write, but only to the explicit --out directory.
    const registry = createService({ source, pullRegistry, platform });
    const result = await registry.execute(input);

    const raw = command === "cat" && !parsed.options.json && parsed.options.match === undefined;
    if (raw && typeof result?.content === "string") {
      // Raw text has no envelope, so a catalogue/version warning goes to stderr instead.
      return {
        code: 0,
        stdout: Buffer.from(result.content, "utf8"),
        ...(typeof result.warning === "string" ? { stderr: `${result.warning}\n` } : {}),
      };
    }
    return { code: 0, stdout: json(result, !!parsed.options.pretty) };
  } catch (error) {
    return errorResult(error);
  }
}
