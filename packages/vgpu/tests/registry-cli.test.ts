import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { runCli } from "../bin/vgpu.js";
import { RegistryError } from "../lib/registry/errors.js";
import { registryHelp } from "../lib/registry/help.js";
import { runRegistry } from "../lib/registry/run.js";
import { registryFixtureSource, startRegistryFixture } from "./registry-transport-fixture.js";

type Call = { input: Record<string, unknown>; service: Record<string, unknown>; source: Record<string, unknown> };

// Records what the parser hands to the service; the service itself is covered by its own tests.
function harness(respond: (input: any) => unknown = (input) => ({ schemaVersion: 1, operation: input.operation })) {
  const calls: Call[] = [];
  let source: Record<string, unknown> = {};
  const options = {
    version: "9.9.9",
    env: {},
    platform: "linux",
    createSource: (sourceOptions: Record<string, unknown>) => {
      source = sourceOptions;
      return { marker: "source" };
    },
    createService: (service: Record<string, unknown>) => ({
      execute: async (input: Record<string, unknown>) => {
        calls.push({ input, service, source });
        return respond(input);
      },
    }),
  };
  return { calls, run: (args: string[], extra = {}) => runRegistry(args, { ...options, ...extra } as never) };
}

function usageError(result: { code: number; stdout?: unknown; stderr?: string }) {
  expect(result.code).toBe(2);
  expect(result.stdout).toBeUndefined();
  const { error } = JSON.parse(result.stderr ?? "");
  expect(error.code).toBe("VGPU-REGISTRY-USAGE");
  return error.message as string;
}

test("registry help is local, lists the four verbs and a task example", async () => {
  const { calls, run } = harness();
  for (const args of [[], ["help"], ["--help"], ["-h"], ["pull", "--help"], ["cat", "a", "-h"]]) {
    expect(await run(args)).toEqual({ code: 0, stdout: registryHelp });
  }
  expect(calls).toHaveLength(0);
  await expect(runCli(["registry", "--help"])).resolves.toEqual({ code: 0, stdout: registryHelp });

  for (const verb of ["search", "show", "cat", "pull"]) expect(registryHelp).toContain(`vgpu registry ${verb} `);
  expect(registryHelp).toContain("npx vgpu registry search whitecaps --primitives");
  expect(registryHelp).toContain("--lines <start:end> | --match <literal>");
  expect(registryHelp).toContain("--out <new-directory> [--dry-run]");
  for (const absent of ["--revision", "--force", "--offline", "--base-url"]) expect(registryHelp).not.toContain(absent);
});

test("the CLI service may download, takes no download root, and reads the configured origin", async () => {
  const { calls, run } = harness();
  await run(["search"]);
  await run(["search"], { env: { VGPU_REGISTRY_BASE_URL: "http://127.0.0.1:1234" } });

  expect(calls[0].service).toEqual({ source: { marker: "source" }, pullRegistry: expect.any(Function), platform: "linux" });
  expect(calls[0].service).not.toHaveProperty("downloadRoot");
  expect(calls[0].source).toMatchObject({ baseUrl: "https://vgpu.sh", version: "9.9.9" });
  expect(calls[1].source).toMatchObject({ baseUrl: "http://127.0.0.1:1234" });
});

test("search maps its query and filters to the service contract", async () => {
  const { calls, run } = harness(() => ({ schemaVersion: 1, operation: "search", results: [{ id: "primitive:foam" }] }));

  const browse = await run(["search"]);
  expect(browse).toEqual({
    code: 0,
    stdout: '{"schemaVersion":1,"operation":"search","results":[{"id":"primitive:foam"}]}\n',
  });
  await run(["search", "breaking", "waves", "--kind", "primitive", "--category=water", "--uses", "primitive:fft-ocean",
    "--limit", "50", "--cursor", "abc_-"]);
  const pretty = await run(["search", "whitecaps", "--pretty"]);

  expect(calls.map((call) => call.input)).toEqual([
    { operation: "search" },
    {
      operation: "search",
      query: "breaking waves",
      kind: "primitive",
      category: "water",
      uses: "primitive:fft-ocean",
      limit: 50,
      cursor: "abc_-",
    },
    { operation: "search", query: "whitecaps" },
  ]);
  expect(pretty.stdout).toBe(`${JSON.stringify({ schemaVersion: 1, operation: "search", results: [{ id: "primitive:foam" }] }, null, 2)}\n`);
});

test("registry search mixes both kinds unless a single filter is requested", async () => {
  const fixture = await startRegistryFixture();
  const options = { env: { VGPU_REGISTRY_BASE_URL: fixture.origin } };
  try {
    const ids = async (...args: string[]) => {
      const result = await runRegistry(["search", "water", ...args], options);
      expect(result.code).toBe(0);
      return JSON.parse(String(result.stdout)).results.map(({ id }: { id: string }) => id);
    };
    expect(await ids()).toEqual(["example:sea", "primitive:foam"]);
    expect(await ids("--examples")).toEqual(["example:sea"]);
    expect(await ids("--primitives")).toEqual(["primitive:foam"]);
    expect(await ids("--kind", "example")).toEqual(["example:sea"]);
    expect(fixture.requests).toEqual(Array(4).fill("POST /api/registry/v1/search"));
  } finally {
    await fixture.close();
  }
});

test("conflicting, repeated and valued filters fail before network access", async () => {
  const { calls, run } = harness();
  for (const args of [["--examples", "--primitives"], ["--examples", "--examples"],
    ["--kind=primitive", "--examples"], ["--primitives", "--kind", "primitive"], ["--examples=true"]]) {
    usageError(await run(["search", "water", ...args]));
  }
  expect(calls).toEqual([]);
});

test("the retired examples command points to registry without forwarding user arguments", async () => {
  const result = await runCli(["examples", "search", "private-query"]);
  expect(result.code).toBe(2);
  expect(result.stderr).toContain("vgpu registry search");
  expect(result.stderr).not.toContain("private-query");
  expect((await runCli(["--help"])).stdout).not.toContain("vgpu examples");
});

test("show takes one id and an optional --full", async () => {
  const { calls, run } = harness();
  await run(["show", "primitive:jacobian-foam"]);
  await run(["show", "fft-ocean", "--full"]);
  expect(calls.map((call) => call.input)).toEqual([
    { operation: "show", id: "primitive:jacobian-foam" },
    { operation: "show", id: "fft-ocean", full: true },
  ]);
});

test("cat prints raw text by default and JSON for --json or --match", async () => {
  const result = {
    schemaVersion: 1,
    operation: "read",
    id: "example:sea",
    path: "main.ts",
    content: "línea\nfoam.encode(frame);\n",
    truncated: false,
  };
  const { calls, run } = harness(() => result);

  const raw = await run(["cat", "example:sea", "main.ts"]);
  expect(raw.code).toBe(0);
  expect(raw.stderr).toBeUndefined();
  expect(Buffer.isBuffer(raw.stdout)).toBe(true);
  expect(raw.stdout.toString("utf8")).toBe(result.content);

  const ranged = await run(["cat", "example:sea", "main.ts", "--lines", "1:20"]);
  expect(ranged.stdout.toString("utf8")).toBe(result.content);

  expect(await run(["cat", "example:sea", "main.ts", "--json"])).toEqual({ code: 0, stdout: `${JSON.stringify(result)}\n` });
  expect(await run(["cat", "example:sea", "main.ts", "--match", "foam.encode(", "--pretty"]))
    .toEqual({ code: 0, stdout: `${JSON.stringify(result, null, 2)}\n` });
  // The literal is data: a value that looks like an option or a pattern is passed through untouched.
  await run(["cat", "example:sea", "main.ts", "--match", "--out"]);
  await run(["cat", "example:sea", "main.ts", "--match=a=.*"]);

  expect(calls.map((call) => call.input)).toEqual([
    { operation: "read", id: "example:sea", path: "main.ts" },
    { operation: "read", id: "example:sea", path: "main.ts", lines: "1:20" },
    { operation: "read", id: "example:sea", path: "main.ts" },
    { operation: "read", id: "example:sea", path: "main.ts", match: "foam.encode(" },
    { operation: "read", id: "example:sea", path: "main.ts", match: "--out" },
    { operation: "read", id: "example:sea", path: "main.ts", match: "a=.*" },
  ]);
});

test("raw cat keeps a service warning out of the file bytes", async () => {
  const { run } = harness(() => ({ schemaVersion: 1, operation: "read", content: "x\n", warning: "Registry built with vgpu 1.0.0" }));
  const result = await run(["cat", "sea", "main.ts"]);
  expect(result.stdout.toString("utf8")).toBe("x\n");
  expect(result.stderr).toBe("Registry built with vgpu 1.0.0\n");
});

test("pull requires --out for both the preview and the write and passes every id", async () => {
  const { calls, run } = harness();

  expect(usageError(await run(["pull", "primitive:foam"]))).toContain("--out");
  expect(usageError(await run(["pull", "primitive:foam", "--dry-run"]))).toContain("--out");
  expect(usageError(await run(["pull", "--out", "./src/foam"]))).toContain("vgpu registry pull <id>...");
  expect(calls).toHaveLength(0);

  await run(["pull", "primitive:foam", "example:sea", "--out", "./src/foam", "--dry-run"]);
  await run(["pull", "primitive:foam", "--out=./src/foam"]);
  expect(calls.map((call) => call.input)).toEqual([
    { operation: "plan", ids: ["primitive:foam", "example:sea"], destination: "./src/foam" },
    { operation: "download", ids: ["primitive:foam"], destination: "./src/foam" },
  ]);
});

test("invalid arguments exit 2 with a typed error and never reach the service", async () => {
  const { calls, run } = harness();
  const invalid = [
    ["nope"],
    ["search", "--kind", "scene"],
    ["search", "--limit", "0"],
    ["search", "--limit", "51"],
    ["search", "--limit", "ten"],
    ["search", "--limit"],
    ["search", "--kind", "--pretty"],
    ["search", "--pretty", "--pretty"],
    ["search", "--pretty=yes"],
    ["search", "-x"],
    ["show"],
    ["show", "a", "b"],
    ["cat", "a"],
    ["cat", "a", "b", "--lines", "1:2", "--match", "x"],
    ["cat", "a", "b", "--lines", "0:2"],
    ["cat", "a", "b", "--lines", "5:2"],
    ["cat", "a", "b", "--lines", "3"],
    ["cat", "a", "b", "--lines", "1-20"],
    ["cat", "a", "b", "--match"],
    ["cat", "a", "b", "--match="],
    ["cat", "a", "b", "--pretty"],
    // Removed from the design: no pinning, overwriting, cache-only mode or alternative host flag.
    ["search", "x", "--revision", "a".repeat(64)],
    ["show", "a", "--revision", "a".repeat(64)],
    ["cat", "a", "b", "--offline"],
    ["pull", "a", "--out", "o", "--force"],
    ["pull", "a", "--out", "o", "--offline"],
    ["search", "x", "--base-url", "https://attacker.example"],
    ["search", "x", "--json"],
    ["show", "a", "--dry-run"],
  ];
  for (const args of invalid) usageError(await run(args));
  expect(calls).toHaveLength(0);
});

test("service failures keep their exit code, typed code and details on stderr", async () => {
  const { run } = harness(() => {
    throw new RegistryError("VGPU-REGISTRY-AMBIGUOUS-ID", "Use example:fft-ocean or primitive:fft-ocean", 2, {
      candidates: ["example:fft-ocean", "primitive:fft-ocean"],
    });
  });
  const result = await run(["show", "fft-ocean"]);
  expect(result.code).toBe(2);
  expect(result.stdout).toBeUndefined();
  expect(JSON.parse(result.stderr)).toEqual({
    error: {
      code: "VGPU-REGISTRY-AMBIGUOUS-ID",
      message: "Use example:fft-ocean or primitive:fft-ocean",
      details: { candidates: ["example:fft-ocean", "primitive:fft-ocean"] },
    },
  });

  const conflict = harness(() => {
    throw new RegistryError("VGPU-REGISTRY-DESTINATION-EXISTS", "Destination exists", 6);
  });
  expect((await conflict.run(["pull", "a", "--out", "o"])).code).toBe(6);
});

test("a dry run with a destination conflict still succeeds with its plan", async () => {
  const plan = { schemaVersion: 1, operation: "plan", canApply: false, conflicts: [{ type: "destination-exists" }] };
  const { run } = harness(() => plan);
  expect(await run(["pull", "a", "--out", "o", "--dry-run"])).toEqual({ code: 0, stdout: `${JSON.stringify(plan)}\n` });
});

test.runIf(["linux", "darwin"].includes(process.platform))(
  "the default wiring searches, reads, previews and pulls over HTTP into the explicit --out only",
  async () => {
    const root = await mkdtemp(join(tmpdir(), "vgpu-registry-cli-"));
    const fixture = await startRegistryFixture();
    const out = join(root, "pulled");
    const run = (args: string[]) => runRegistry(args, { version: "0.0.0-fixture", env: { VGPU_REGISTRY_BASE_URL: fixture.origin } });
    try {
      const search = await run(["search", "whitecaps"]);
      expect(search.code).toBe(0);
      expect(JSON.parse(String(search.stdout))).toMatchObject({
        schemaVersion: 1,
        operation: "search",
        results: [expect.objectContaining({ id: "primitive:foam" })],
      });

      expect(fixture.requests).toEqual(["POST /api/registry/v1/search"]);
      const cat = await run(["cat", "example:sea", "main.ts"]);
      expect(cat).toEqual({ code: 0, stdout: Buffer.from(registryFixtureSource) });

      const preview = await run(["pull", "example:sea", "--out", out, "--dry-run"]);
      expect(preview.code).toBe(0);
      expect(JSON.parse(String(preview.stdout))).toMatchObject({
        operation: "plan",
        resolved: ["example:sea", "primitive:foam"],
        canApply: true,
        written: false,
      });
      expect(await readdir(root)).toEqual([]);

      const pulled = await run(["pull", "example:sea", "--out", out]);
      expect(pulled.code).toBe(0);
      expect(JSON.parse(String(pulled.stdout))).toMatchObject({ operation: "download", written: true });
      expect(await readFile(join(out, "examples", "sea", "main.ts"), "utf8")).toBe(registryFixtureSource);
      expect(await readFile(join(out, "foam", "main.ts"), "utf8")).toBe(registryFixtureSource);

      // A repeat never overwrites: the preview reports the conflict, the write exits 6.
      const repeatPreview = await run(["pull", "example:sea", "--out", out, "--dry-run"]);
      expect(repeatPreview.code).toBe(0);
      const repeatPlan = JSON.parse(String(repeatPreview.stdout));
      expect(repeatPlan.canApply).toBe(false);
      expect(repeatPlan).not.toHaveProperty("applyArgs");
      const repeat = await run(["pull", "example:sea", "--out", out]);
      expect(repeat.code).toBe(6);
      expect(repeat.stdout).toBeUndefined();
      expect(JSON.parse(repeat.stderr).error.code).toMatch(/^VGPU-REGISTRY-/u);

      const missing = await run(["show", "primitive:absent"]);
      expect(missing.code).toBe(3);
      expect(fixture.requests[0]).toBe("POST /api/registry/v1/search");
      expect(fixture.requests.slice(1).every((request) => request.startsWith("GET /api/registry/v1/"))).toBe(true);
    } finally {
      await fixture.close();
      await rm(root, { recursive: true, force: true });
    }
  },
);

test("only release candidates use the canary registry; stable stays on production", async () => {
  const { calls, run } = harness();
  await run(["search"], { version: "0.7.0-rc.0" });
  await run(["search"], { version: "0.7.0" });
  expect(calls.map(({ source }) => source.baseUrl)).toEqual(["https://canary.vgpu.sh", "https://vgpu.sh"]);
});

test("remote search sends only page fields, using the same automatic fallback as the site", async () => {
  const calls: unknown[] = [];
  const fetchImpl = async (url: string, init: RequestInit) => {
    calls.push([url, init.method, init.redirect, JSON.parse(String(init.body))]);
    return Response.json({ schemaVersion: 1, vgpuVersion: "0.7.0", match: "none", total: 0, results: [] });
  };
  const run = (args: string[]) => runRegistry(["search", ...args], { version: "0.7.0", env: {}, fetchImpl } as never);
  for (const args of [["waves", "--pretty"], [], ["--cursor", "abc"]]) expect((await run(args)).code).toBe(0);
  const prefix = ["https://vgpu.sh/api/registry/v1/search", "POST", "error"];
  expect(calls).toEqual([[...prefix, { query: "waves", limit: 8 }], [...prefix, { limit: 8 }], [...prefix, { cursor: "abc" }]]);
});

test("rejects invalid search data and maps typed errors without fetching the index", async () => {
  for (const [status, code] of [[200, 5], [400, 2], [404, 4], [429, 4], [503, 4]]) {
    let calls = 0;
    const result = await runRegistry(["search", "water"], {env: {}, fetchImpl: async () => {
      calls++;
      return Response.json({unexpected: "private provider message"}, {status});
    }});
    expect(result.code).toBe(code);
    expect(result.stderr).not.toContain("private provider message");
    expect(calls).toBe(1);
  }
});
