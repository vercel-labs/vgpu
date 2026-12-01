// The harness lists of the vgpu agents, kept in one place so the definitions cannot drift apart.
//
// A harness is the coding-agent program that runs the model: fx, Claude Code or Codex. Every agent
// lists all three. subharness tries them in the order given and uses the first one that can start
// (CLI installed, logged in, model reachable). A task that fails after it started is not retried on
// the next harness.
//
// Each function below is named after the model its first harness runs. An agent picks one and says
// what it may do: which tools Claude Code allows and how Codex is sandboxed.
import { claudeCode, codex, fx } from "subharness";

type Effort = "high" | "xhigh";

/** Tools the Claude Code harness allows. */
const claudeToolSets = {
  /** Read-only agents: reviewers. */
  read: ["Read", "Glob", "Grep", "Bash"],
  /** Agents that edit files. */
  write: ["Read", "Glob", "Grep", "Bash", "Write", "Edit"],
  /** Agents that edit files and look things up on the web. */
  writeAndWeb: ["Read", "Glob", "Grep", "Bash", "Write", "Edit", "WebFetch", "WebSearch"],
  /** Researchers: they create findings files and browse, but never edit existing files. */
  research: ["Read", "Glob", "Grep", "Bash", "Write", "WebFetch", "WebSearch"],
} as const;

/** How the Codex harness is sandboxed. */
const codexSandboxes = {
  /** May write inside the workspace and use the network. */
  write: { approvalPolicy: "never", sandboxMode: "workspace-write", networkAccessEnabled: true },
  /** May write inside the workspace; no network. */
  writeOffline: { approvalPolicy: "never", sandboxMode: "workspace-write" },
  /** May not write at all. */
  readOnly: { approvalPolicy: "never", sandboxMode: "read-only" },
} as const;

type Options = {
  /** Reasoning effort for all three harnesses. Defaults to "high". */
  effort?: Effort;
  claudeTools: keyof typeof claudeToolSets;
  /** Defaults to "write". */
  codexSandbox?: keyof typeof codexSandboxes;
  /** Overrides the family's usual Codex model. */
  codexModel?: string;
};

const fxHarness = (model: string, effort?: Effort) =>
  fx({ model, ...(effort ? { effort } : {}), permissionMode: "auto" });

const claudeHarness = (model: string, tools: keyof typeof claudeToolSets, effort?: Effort) =>
  claudeCode({
    model,
    ...(effort ? { effort } : {}),
    permissionMode: "dontAsk",
    allowedTools: [...claudeToolSets[tools]],
  });

const codexHarness = (model: string, sandbox: keyof typeof codexSandboxes, effort?: Effort) =>
  codex({ model, ...(effort ? { effort } : {}), ...codexSandboxes[sandbox] });

/** fx Claude Opus, then Claude Code Opus, then Codex (gpt-6.2-astra unless overridden). */
export const opusFirst = ({ effort = "high", claudeTools, codexSandbox = "write", codexModel = "gpt-6.2-astra" }: Options) => [
  fxHarness("anthropic/claude-opus-5.5", effort),
  claudeHarness("claude-opus-5.5", claudeTools, effort),
  codexHarness(codexModel, codexSandbox, effort),
];

/** fx Claude Sonnet, then Claude Code Sonnet, then Codex (gpt-6.2-sol unless overridden). */
export const sonnetFirst = ({ effort = "high", claudeTools, codexSandbox = "write", codexModel = "gpt-6.2-sol" }: Options) => [
  fxHarness("anthropic/claude-sonnet-5.5", effort),
  claudeHarness("claude-sonnet-5.5", claudeTools, effort),
  codexHarness(codexModel, codexSandbox, effort),
];

/** fx gpt-6.2-astra, then Codex gpt-6.2-astra, then Claude Code Opus. */
export const astraFirst = ({ effort = "high", claudeTools, codexSandbox = "write" }: Omit<Options, "codexModel">) => [
  fxHarness("openai/gpt-6.2-astra", effort),
  codexHarness("gpt-6.2-astra", codexSandbox, effort),
  claudeHarness("claude-opus-5.5", claudeTools, effort),
];

/** The cheap, fast list for researchers: fx Gemini Flash, then Codex gpt-5.6-luna, then Claude Code Haiku. No effort setting. */
export const flashFirst = () => [
  fxHarness("google/gemini-3.8-flash"),
  codexHarness("gpt-5.6-luna", "write"),
  claudeHarness("claude-haiku-5.5", "research"),
];
