import { Client, InMemoryTransport, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { afterEach, expect, test } from "vitest";
import { createVgpuMcpHttpHandler } from "../lib/mcp/http.js";
import { MCP_MAX_READ_CHARACTERS, createVgpuMcpServer } from "../lib/mcp/server.js";
import { RegistryError } from "../lib/registry/errors.js";
import { runRegistry } from "../lib/registry/run.js";
import { createRegistryService } from "../lib/registry/service.js";
import { createRegistrySource } from "../lib/registry/source.js";
import { registryFixtureObjects, registryFixtureSource } from "./registry-transport-fixture.js";

const cleanups: Array<() => Promise<void>> = [];
const clientInfo = { name: "vgpu-registry-test", version: "1.0.0" };
const idle = { execute: () => ({ operation: "search", results: [] }) };
type Execute = (input: any, options?: { signal?: AbortSignal }) => unknown;

afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()));
});

async function connect(execute: Execute, { allowDownload = false } = {}) {
  const server = createVgpuMcpServer({
    version: "0.2.0",
    docs: idle,
    examples: idle,
    registry: { execute },
    allowDownload,
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client(clientInfo);
  cleanups.push(async () => {
    await client.close();
    await server.close();
  });
  await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
  return client;
}

async function connectHosted(registry: { execute: Execute }) {
  const handler = createVgpuMcpHttpHandler({ version: "0.2.0", docs: idle, examples: idle, registry });
  const transport = new StreamableHTTPClientTransport(new URL("https://vgpu.sh/api/mcp"), {
    fetch: (input, init) => handler.fetch(new Request(input, init)),
  });
  const client = new Client(clientInfo, { versionNegotiation: { mode: "auto" } });
  cleanups.push(async () => {
    await client.close().catch(() => undefined);
    await handler.close();
  });
  await client.connect(transport);
  return client;
}

// Invalid arguments may surface as a protocol error or as a tool error; both mean "not executed".
async function refused(client: Client, args: Record<string, unknown>) {
  try {
    return (await client.callTool({ name: "registry", arguments: args })).isError === true;
  } catch {
    return true;
  }
}

function realService() {
  const objects = registryFixtureObjects();
  const source = createRegistrySource({ version: "0.0.0-fixture", read: async (path: string) => objects.get(path)! });
  return createRegistryService({ source });
}

test("servers without a registry service keep exactly the docs and examples tools", async () => {
  const server = createVgpuMcpServer({ version: "0.2.0", docs: idle, examples: idle });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client(clientInfo);
  cleanups.push(async () => {
    await client.close();
    await server.close();
  });
  await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
  expect((await client.listTools()).tools.map((tool) => tool.name)).toEqual(["docs", "examples"]);
});

test("the read-only registry tool has no destination, no download and leaves existing tools untouched", async () => {
  const calls: unknown[] = [];
  const client = await connect((input) => {
    calls.push(input);
    return { schemaVersion: 1, operation: input.operation };
  });

  const listed = await client.listTools();
  expect(listed.tools.map((tool) => tool.name)).toEqual(["docs", "examples", "registry"]);
  const registry = listed.tools.find((tool) => tool.name === "registry");
  expect(registry?.annotations).toMatchObject({
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  });
  const schema = JSON.stringify(registry?.inputSchema);
  for (const operation of ["search", "show", "read", "plan"]) expect(schema).toContain(`"${operation}"`);
  for (const absent of ['"download"', '"destination"', '"out"', '"revision"', '"offline"', '"force"']) {
    expect(schema).not.toContain(absent);
  }
  expect(client.getInstructions()).toContain("Use registry to find");
  expect(client.getInstructions()).not.toContain("destination");

  expect(await refused(client, { operation: "download", ids: ["primitive:foam"], destination: "foam" })).toBe(true);
  expect(await refused(client, { operation: "plan", ids: ["primitive:foam"], destination: "foam" })).toBe(true);
  expect(await refused(client, { operation: "plan", ids: [] })).toBe(true);
  expect(await refused(client, { operation: "show", id: "primitive:foam", revision: "a".repeat(64) })).toBe(true);
  expect(await refused(client, { operation: "show", id: "../etc/passwd" })).toBe(true);
  expect(await refused(client, { operation: "read", id: "foam", path: "main.ts", lines: "0:3" })).toBe(true);
  expect(calls).toHaveLength(0);

  const plan = await client.callTool({ name: "registry", arguments: { operation: "plan", ids: ["primitive:foam"] } });
  expect(plan.isError).not.toBe(true);
  expect(calls).toEqual([{ operation: "plan", ids: ["primitive:foam"] }]);
});

test("the hosted HTTP handler serves the registry read-only", async () => {
  const client = await connectHosted(realService());

  const registry = (await client.listTools()).tools.find((tool) => tool.name === "registry");
  expect(registry?.annotations?.readOnlyHint).toBe(true);
  const schema = JSON.stringify(registry?.inputSchema);
  expect(schema).not.toContain('"download"');
  expect(schema).not.toContain('"destination"');

  const search = await client.callTool({
    name: "registry",
    arguments: { operation: "search", query: "whitecaps", kind: "primitive" },
  });
  expect(search.isError).not.toBe(true);
  expect(search.structuredContent).toMatchObject({
    schemaVersion: 1,
    operation: "search",
    results: [expect.objectContaining({ id: "primitive:foam" })],
  });

  const plan = await client.callTool({ name: "registry", arguments: { operation: "plan", ids: ["example:sea"] } });
  expect(plan.structuredContent).toMatchObject({
    schemaVersion: 1,
    operation: "plan",
    resolved: ["example:sea", "primitive:foam"],
    destinationChecked: false,
    written: false,
  });
  expect(await refused(client, { operation: "download", ids: ["example:sea"], destination: "sea" })).toBe(true);
});

test("a scoped server advertises plan destinations and download with relative paths only", async () => {
  const calls: unknown[] = [];
  const client = await connect((input) => {
    calls.push(input);
    return { schemaVersion: 1, operation: input.operation };
  }, { allowDownload: true });

  const registry = (await client.listTools()).tools.find((tool) => tool.name === "registry");
  expect(registry?.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false, idempotentHint: false });
  const schema = JSON.stringify(registry?.inputSchema);
  expect(schema).toContain('"download"');
  expect(schema).toContain('"destination"');
  expect(schema).not.toContain('"out"');
  expect(client.getInstructions()).toContain("registry.download");

  for (const destination of ["/tmp/foam", "../foam", "src/../../foam", "C:\\foam", "\\\\host\\share", ""]) {
    expect(await refused(client, { operation: "download", ids: ["primitive:foam"], destination }), destination).toBe(true);
    expect(await refused(client, { operation: "plan", ids: ["primitive:foam"], destination }), destination).toBe(true);
  }
  expect(await refused(client, { operation: "download", ids: ["primitive:foam"] })).toBe(true);
  expect(calls).toHaveLength(0);

  await client.callTool({ name: "registry", arguments: { operation: "plan", ids: ["primitive:foam"] } });
  await client.callTool({ name: "registry", arguments: { operation: "plan", ids: ["primitive:foam"], destination: "src/foam" } });
  await client.callTool({
    name: "registry",
    arguments: { operation: "download", ids: ["primitive:foam", "example:sea"], destination: "src/foam" },
  });
  expect(calls).toEqual([
    { operation: "plan", ids: ["primitive:foam"] },
    { operation: "plan", ids: ["primitive:foam"], destination: "src/foam" },
    { operation: "download", ids: ["primitive:foam", "example:sea"], destination: "src/foam" },
  ]);
});

test("read returns the source as text once and pages it without changing the service input", async () => {
  const content = `${"x".repeat(99)}\n`.repeat(1000);
  const calls: unknown[] = [];
  let truncated = false;
  const client = await connect((input) => {
    calls.push(input);
    return { schemaVersion: 1, operation: "read", id: "example:sea", path: "main.ts", content, truncated };
  });

  const first = await client.callTool({
    name: "registry",
    arguments: { operation: "read", id: "example:sea", path: "main.ts", lines: "1:1000" },
  });
  expect(first.content).toEqual([{ type: "text", text: content.slice(0, MCP_MAX_READ_CHARACTERS) }]);
  expect(first.structuredContent).toEqual({
    schemaVersion: 1,
    operation: "read",
    id: "example:sea",
    path: "main.ts",
    offset: 0,
    limit: MCP_MAX_READ_CHARACTERS,
    characters: MCP_MAX_READ_CHARACTERS,
    totalCharacters: content.length,
    truncated: true,
    nextOffset: MCP_MAX_READ_CHARACTERS,
  });

  // The service marked this text as an excerpt of the file; the last page must still say so.
  truncated = true;
  const last = await client.callTool({
    name: "registry",
    arguments: { operation: "read", id: "example:sea", path: "main.ts", match: "x", offset: MCP_MAX_READ_CHARACTERS },
  });
  expect(last.content).toEqual([{ type: "text", text: content.slice(MCP_MAX_READ_CHARACTERS) }]);
  expect(last.structuredContent).toMatchObject({ offset: MCP_MAX_READ_CHARACTERS, truncated: true });
  expect(last.structuredContent).not.toHaveProperty("nextOffset");

  expect(calls).toEqual([
    { operation: "read", id: "example:sea", path: "main.ts", lines: "1:1000" },
    { operation: "read", id: "example:sea", path: "main.ts", match: "x" },
  ]);
});

test("registry errors keep their typed code and bounded details", async () => {
  let details: unknown = { candidates: ["example:fft-ocean", "primitive:fft-ocean"] };
  const client = await connect(() => {
    throw new RegistryError("VGPU-REGISTRY-AMBIGUOUS-ID", "Use example:fft-ocean or primitive:fft-ocean", 2, details);
  });

  const ambiguous = await client.callTool({ name: "registry", arguments: { operation: "show", id: "fft-ocean" } });
  expect(ambiguous.isError).toBe(true);
  expect(ambiguous.content).toEqual([
    { type: "text", text: "VGPU-REGISTRY-AMBIGUOUS-ID: Use example:fft-ocean or primitive:fft-ocean" },
  ]);
  expect(ambiguous.structuredContent).toEqual({
    error: {
      code: "VGPU-REGISTRY-AMBIGUOUS-ID",
      message: "Use example:fft-ocean or primitive:fft-ocean",
      details: { candidates: ["example:fft-ocean", "primitive:fft-ocean"] },
    },
  });

  details = { dump: "x".repeat(64 * 1024) };
  const oversized = await client.callTool({ name: "registry", arguments: { operation: "show", id: "fft-ocean" } });
  expect(oversized.structuredContent).toEqual({
    error: { code: "VGPU-REGISTRY-AMBIGUOUS-ID", message: "Use example:fft-ocean or primitive:fft-ocean" },
  });
});

test("the registry tool forwards the MCP cancellation signal", async () => {
  let received: AbortSignal | undefined;
  let started!: () => void;
  const operationStarted = new Promise<void>((resolve) => { started = resolve; });
  const client = await connect((_input, options) => {
    received = options?.signal;
    started();
    return new Promise((_resolve, reject) => {
      options?.signal?.addEventListener("abort", () => reject(options.signal?.reason), { once: true });
    });
  });

  const controller = new AbortController();
  const pending = client.callTool(
    { name: "registry", arguments: { operation: "search", query: "foam" } },
    { signal: controller.signal },
  );
  await operationStarted;
  controller.abort(new DOMException("cancelled by test", "AbortError"));
  await expect(pending).rejects.toThrow(/AbortError: cancelled by test/u);
  expect(received?.aborted).toBe(true);
});

test("the CLI and the MCP tool send the same input and return the same data", async () => {
  const objects = registryFixtureObjects();
  const seen: { cli: unknown[]; mcp: unknown[] } = { cli: [], mcp: [] };
  const recording = (into: unknown[]) => {
    const service = createRegistryService({
      source: createRegistrySource({ version: "0.0.0-fixture", read: async (path: string) => objects.get(path)! }),
    });
    return {
      execute: (input: unknown, options?: { signal?: AbortSignal }) => {
        into.push(input);
        return service.execute(input as never, options);
      },
    };
  };
  const client = await connect(recording(seen.mcp).execute);
  const cli = (args: string[]) => runRegistry(args, { env: {}, createService: () => recording(seen.cli) } as never);

  const pairs: Array<[string[], Record<string, unknown>]> = [
    [["search", "whitecaps", "--kind", "primitive", "--limit", "5"],
      { operation: "search", query: "whitecaps", kind: "primitive", limit: 5 }],
    [["search", "--uses", "primitive:foam"], { operation: "search", uses: "primitive:foam" }],
    [["show", "foam"], { operation: "show", id: "foam" }],
    [["show", "example:sea", "--full"], { operation: "show", id: "example:sea", full: true }],
    [["cat", "example:sea", "main.ts", "--lines", "2:2", "--json"],
      { operation: "read", id: "example:sea", path: "main.ts", lines: "2:2" }],
    [["cat", "example:sea", "main.ts", "--match", "foam.encode("],
      { operation: "read", id: "example:sea", path: "main.ts", match: "foam.encode(" }],
  ];
  for (const [args, input] of pairs) {
    const fromCli = await cli(args);
    expect(fromCli.code, args.join(" ")).toBe(0);
    const viaMcp = await client.callTool({ name: "registry", arguments: input });
    expect(viaMcp.isError, args.join(" ")).not.toBe(true);

    const { content, ...structured } = JSON.parse(String(fromCli.stdout));
    if (input.operation === "read") {
      expect(viaMcp.content).toEqual([{ type: "text", text: content }]);
      expect(viaMcp.structuredContent).toEqual(structured);
    } else {
      expect(viaMcp.structuredContent).toEqual({ ...structured, ...(content === undefined ? {} : { content }) });
    }
  }
  expect(seen.mcp).toEqual(seen.cli);
  expect(seen.mcp).toHaveLength(pairs.length);

  const raw = await cli(["cat", "example:sea", "main.ts"]);
  expect(raw.stdout.toString("utf8")).toBe(registryFixtureSource);
});


test("registry clients can follow every nextOffset beyond the examples limit", async () => {
  const content = "a".repeat(2_721_150);
  const client = await connect(() => ({ operation: "read", content }));
  let offset = 0;
  do {
    const result = await client.callTool({name: "registry", arguments: {operation:"read",id:"example:undertow",path:"reef.gltf.json",offset}});
    expect(result.isError).not.toBe(true);
    const meta = result.structuredContent as {characters: number; nextOffset?: number};
    offset += meta.characters;
    if (!meta.nextOffset) break;
    expect(meta.nextOffset).toBe(offset);
  } while (offset < content.length);
  expect(offset).toBe(content.length);
});
