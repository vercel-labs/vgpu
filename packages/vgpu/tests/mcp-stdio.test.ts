import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport, getDefaultEnvironment } from "@modelcontextprotocol/client/stdio";
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, test } from "vitest";
import { startExamplesFixture } from "./examples-fixture.js";
import { registryFixtureSource, startRegistryFixture } from "./registry-transport-fixture.js";

const cliPath = fileURLToPath(new URL("../bin/vgpu.js", import.meta.url));
const workspaceRoot = fileURLToPath(new URL("../../..", import.meta.url));
const supportsDownload = ["linux", "darwin"].includes(process.platform);
const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()?.();
});

async function temporaryDirectory(prefix: string) {
  const directory = await mkdtemp(join(tmpdir(), prefix));
  cleanups.push(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

async function connectStdio({
  args = [],
  cwd = workspaceRoot,
  env,
  nodeArgs = [],
}: {
  args?: string[];
  cwd?: string;
  env?: Record<string, string>;
  nodeArgs?: string[];
} = {}) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [...nodeArgs, cliPath, "mcp", ...args],
    cwd,
    env: env && { ...getDefaultEnvironment(), ...env },
    stderr: "pipe",
  });
  const client = new Client({ name: "vgpu-stdio-test", version: "1.0.0" });
  cleanups.push(() => client.close().catch(() => undefined));
  await client.connect(transport);
  return client;
}

test("bare vgpu mcp serves docs, read-only examples and a read-only registry over stdio", async () => {
  const client = await connectStdio();
  const listed = await client.listTools();
  expect(listed.tools.map((tool) => tool.name).sort()).toEqual(["docs", "examples", "registry"]);
  expect(JSON.stringify(listed.tools.find((tool) => tool.name === "examples")?.inputSchema))
    .not.toContain('"download"');
  const registry = listed.tools.find((tool) => tool.name === "registry");
  expect(registry?.annotations).toMatchObject({ readOnlyHint: true, openWorldHint: true });
  const registrySchema = JSON.stringify(registry?.inputSchema);
  expect(registrySchema).not.toContain('"download"');
  expect(registrySchema).not.toContain('"destination"');
});

test("bare vgpu mcp reads the registry origin without any write capability", async () => {
  const root = await temporaryDirectory("vgpu-mcp-registry-bare-");
  const fixture = await startRegistryFixture();
  cleanups.push(fixture.close);
  const client = await connectStdio({ cwd: root, env: { VGPU_REGISTRY_BASE_URL: fixture.origin } });

  const search = await client.callTool({ name: "registry", arguments: { operation: "search", query: "whitecaps" } });
  expect(search.isError).not.toBe(true);
  expect(search.structuredContent).toMatchObject({
    schemaVersion: 1,
    operation: "search",
    results: [expect.objectContaining({ id: "primitive:foam" })],
  });

  const read = await client.callTool({
    name: "registry",
    arguments: { operation: "read", id: "example:sea", path: "main.ts" },
  });
  expect(read.content).toEqual([{ type: "text", text: registryFixtureSource }]);
  expect(read.structuredContent).toMatchObject({ operation: "read", id: "example:sea", path: "main.ts", truncated: false });

  const plan = await client.callTool({ name: "registry", arguments: { operation: "plan", ids: ["example:sea"] } });
  expect(plan.structuredContent).toMatchObject({ operation: "plan", destinationChecked: false, written: false });

  const download = await client
    .callTool({ name: "registry", arguments: { operation: "download", ids: ["example:sea"], destination: "sea" } })
    .then((result) => result.isError === true, () => true);
  expect(download).toBe(true);
  expect(await readdir(root)).toEqual([]);
});

test("vgpu mcp does not advertise download when the platform cannot publish safely", async () => {
  const root = await temporaryDirectory("vgpu-mcp-windows-");
  const nodeArgs: string[] = [];
  if (process.platform !== "win32") {
    const preload = join(root, "windows-platform.mjs");
    await writeFile(preload, 'Object.defineProperty(process, "platform", { value: "win32" });\n');
    nodeArgs.push("--import", preload);
  }
  const client = await connectStdio({
    args: ["--output-dir", root],
    nodeArgs,
  });
  const examples = (await client.listTools()).tools.find((tool) => tool.name === "examples");
  expect(examples?.annotations?.readOnlyHint).toBe(true);
  expect(examples?.annotations?.openWorldHint).toBe(true);
  const schema = JSON.stringify(examples?.inputSchema);
  expect(schema).toContain('"offline"');
  expect(schema).not.toContain('"download"');
  const registry = (await client.listTools()).tools.find((tool) => tool.name === "registry");
  expect(registry?.annotations?.readOnlyHint).toBe(true);
  expect(JSON.stringify(registry?.inputSchema)).not.toContain('"download"');
  expect(JSON.stringify(registry?.inputSchema)).not.toContain('"destination"');
});

test.runIf(supportsDownload)(
  "vgpu mcp advertises download when explicitly configured from cwd",
  async () => {
    const root = await temporaryDirectory("vgpu-mcp-project-cwd-");
    const client = await connectStdio({
      args: ["--project-from-cwd"],
      cwd: root,
      env: { VGPU_MCP_OUTPUT_DIR: "ignored-relative-value" },
    });
    const examples = (await client.listTools()).tools.find((tool) => tool.name === "examples");
    expect(JSON.stringify(examples?.inputSchema)).toContain('"download"');
  },
);

test.runIf(supportsDownload)(
  "vgpu mcp uses VGPU_MCP_OUTPUT_DIR when no CLI selector is supplied",
  async () => {
    const root = await temporaryDirectory("vgpu-mcp-output-env-");
    const client = await connectStdio({
      env: { VGPU_MCP_OUTPUT_DIR: root },
    });
    const examples = (await client.listTools()).tools.find((tool) => tool.name === "examples");
    expect(JSON.stringify(examples?.inputSchema)).toContain('"download"');
  },
);

test.runIf(supportsDownload)(
  "explicit output directory overrides the environment and downloads beneath its canonical target",
  async () => {
    const root = await temporaryDirectory("vgpu-mcp-download-e2e-");
    const canonicalRoot = join(root, "output");
    const outputAlias = join(root, "output-alias");
    await mkdir(canonicalRoot);
    await symlink(canonicalRoot, outputAlias, "dir");
    const fixture = await startExamplesFixture();
    cleanups.push(fixture.close);
    const client = await connectStdio({
      args: ["--output-dir", outputAlias],
      env: {
        VGPU_CACHE_DIR: join(root, "cache"),
        VGPU_EXAMPLES_BASE_URL: fixture.origin,
        VGPU_MCP_OUTPUT_DIR: "ignored-relative-value",
      },
    });
    const examples = (await client.listTools()).tools.find((tool) => tool.name === "examples");
    expect(examples?.annotations?.readOnlyHint).toBe(false);
    expect(JSON.stringify(examples?.inputSchema)).toContain('"download"');

    const result = await client.callTool({
      name: "examples",
      arguments: { operation: "download", id: "gradient", destination: "downloaded" },
    });
    expect(result.isError).not.toBe(true);
    expect(result.structuredContent).toMatchObject({
      operation: "download",
      id: "gradient",
      destination: join(await realpath(canonicalRoot), "downloaded"),
      files: 1,
      bytes: fixture.source.byteLength,
    });
    expect(await readFile(join(canonicalRoot, "downloaded", "example.ts"), "utf8"))
      .toBe(fixture.source.toString("utf8"));
  },
);

test.runIf(supportsDownload)(
  "a scoped vgpu mcp previews and downloads registry source beneath its output directory only",
  async () => {
    const root = await temporaryDirectory("vgpu-mcp-registry-scoped-");
    const output = join(root, "output");
    await mkdir(output);
    const fixture = await startRegistryFixture();
    cleanups.push(fixture.close);
    const client = await connectStdio({
      args: ["--output-dir", output],
      cwd: root,
      env: { VGPU_REGISTRY_BASE_URL: fixture.origin },
    });
    const registry = (await client.listTools()).tools.find((tool) => tool.name === "registry");
    expect(registry?.annotations?.readOnlyHint).toBe(false);
    expect(JSON.stringify(registry?.inputSchema)).toContain('"download"');

    for (const destination of ["../escaped", join(root, "absolute")]) {
      const refused = await client
        .callTool({ name: "registry", arguments: { operation: "download", ids: ["example:sea"], destination } })
        .then((result) => result.isError === true, () => true);
      expect(refused, destination).toBe(true);
    }

    const plan = await client.callTool({
      name: "registry",
      arguments: { operation: "plan", ids: ["example:sea"], destination: "sea" },
    });
    expect(plan.isError).not.toBe(true);
    expect(plan.structuredContent).toMatchObject({
      operation: "plan",
      resolved: ["example:sea", "primitive:foam"],
      canApply: true,
      destinationChecked: true,
      written: false,
    });
    expect(await readdir(output)).toEqual([]);

    const downloaded = await client.callTool({
      name: "registry",
      arguments: { operation: "download", ids: ["example:sea"], destination: "sea" },
    });
    expect(downloaded.isError).not.toBe(true);
    expect(downloaded.structuredContent).toMatchObject({
      operation: "download",
      destination: join(await realpath(output), "sea"),
      written: true,
    });
    expect(await readFile(join(output, "sea", "examples", "sea", "main.ts"), "utf8")).toBe(registryFixtureSource);
    expect(await readFile(join(output, "sea", "foam", "main.ts"), "utf8")).toBe(registryFixtureSource);
    expect((await readdir(root)).sort()).toEqual(["output"]);
  },
);
