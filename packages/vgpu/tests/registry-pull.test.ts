import { afterEach, describe, expect, test, vi } from "vitest";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RegistryError } from "../lib/registry/errors.js";
import { pullRegistry } from "../lib/registry/pull.js";
import { resolveClosure } from "../lib/registry/plan.js";

const inspections = vi.hoisted(() => ({ count: 0 }));
vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  const counted = <T extends (...args: any[]) => any>(fn: T) =>
    ((...args: any[]) => {
      inspections.count++;
      return fn(...args);
    }) as T;
  return { ...actual, lstat: counted(actual.lstat), realpath: counted(actual.realpath) };
});

type FileSpec = [path: string, role: string, content?: string];
interface ItemSpec {
  uses?: string[];
  files?: FileSpec[];
  packages?: string[];
  notices?: string[];
  canPull?: boolean;
  blockedReason?: string;
}

const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

function catalogue(specs: Record<string, ItemSpec>) {
  const items = new Map<string, any>();
  const manifests = new Map<string, any>();
  const contents = new Map<string, Uint8Array>();
  const calls = { manifest: [] as string[], file: [] as string[] };
  for (const [id, spec] of Object.entries(specs)) {
    const [kind, slug] = id.split(":");
    const files = (spec.files ?? [[`${slug}.ts`, "typescript"]]).map(([path, role, content]) => {
      const bytes = new TextEncoder().encode(content ?? `// ${id} ${path}\n`);
      contents.set(`${id}/${path}`, bytes);
      return { path, role, size: bytes.byteLength, sha256: digest(bytes) };
    });
    manifests.set(id, {
      schemaVersion: 1,
      id,
      description: id,
      packages: spec.packages ?? ["vgpu"],
      inputs: [],
      integration: [],
      notices: spec.notices ?? [],
      files,
    });
    items.set(id, {
      id,
      kind,
      slug,
      title: slug,
      summary: slug,
      category: "test",
      aliases: [],
      exports: [],
      uses: spec.uses ?? [],
      canPull: spec.canPull ?? true,
      ...(spec.blockedReason ? { blockedReason: spec.blockedReason } : {}),
      manifestSha256: "0".repeat(64),
    });
  }
  const source = {
    manifest: async (item: any, _options?: { signal?: AbortSignal }) => {
      calls.manifest.push(item.id);
      return manifests.get(item.id);
    },
    file: async (item: any, file: any, _options?: { signal?: AbortSignal }): Promise<Uint8Array> => {
      calls.file.push(`${item.id}/${file.path}`);
      return contents.get(`${item.id}/${file.path}`)!;
    },
  };
  return { items, manifests, contents, calls, source };
}

// The shape of the realistic-ocean acceptance gate: six direct primitives, seven resolved, GGX
// only through microfacet water, and the sky-view LUT reachable by two paths.
const ocean = () =>
  catalogue({
    "example:realistic-ocean": {
      uses: [
        "primitive:fft-ocean",
        "primitive:jacobian-foam",
        "primitive:microfacet-water",
        "primitive:sky-view-lut",
        "primitive:raymarched-cloud-layer",
        "primitive:pyramid-bloom",
      ],
      files: [
        ["realistic-ocean.ts", "typescript"],
        ["realistic-ocean.wgsl", "wgsl"],
        ["passes/water.wgsl", "pass"],
        ["helpers.ts", "source"],
        ["README.md", "readme"],
      ],
      packages: ["vgpu", "@vgpu/wgsl"],
    },
    "primitive:fft-ocean": {},
    "primitive:jacobian-foam": {
      files: [
        ["jacobian-foam.ts", "typescript"],
        ["jacobian-foam.wgsl", "wgsl"],
        ["passes/accumulate.wgsl", "pass"],
        ["README.md", "readme"],
      ],
    },
    "primitive:microfacet-water": { uses: ["primitive:ggx-microfacet-brdf", "primitive:sky-view-lut"] },
    "primitive:ggx-microfacet-brdf": {
      files: [
        ["ggx-microfacet-brdf.wgsl", "wgsl"],
        ["NOTICE.md", "notice"],
      ],
      packages: [],
      notices: ["GGX terms adapted under MIT; keep NOTICE.md."],
    },
    "primitive:sky-view-lut": {},
    "primitive:raymarched-cloud-layer": {},
    "primitive:pyramid-bloom": {},
  });

const cleanup: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  await Promise.all(cleanup.splice(0).map((run) => run()));
});
async function temp(prefix = "registry-pull-") {
  const root = await mkdtemp(join(tmpdir(), prefix));
  cleanup.push(() => rm(root, { recursive: true, force: true }));
  return root;
}
async function tree(root: string, base = ""): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(join(root, base), { withFileTypes: true })) {
    const path = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) found.push(...(await tree(root, path)));
    else found.push(path);
  }
  return found.sort();
}

describe("resolveClosure", () => {
  test("orders roots before what they use and keeps each item once", () => {
    const { items } = ocean();
    const resolved = resolveClosure(["example:realistic-ocean"], items);
    expect(resolved).toEqual([
      "example:realistic-ocean",
      "primitive:fft-ocean",
      "primitive:jacobian-foam",
      "primitive:microfacet-water",
      "primitive:ggx-microfacet-brdf",
      "primitive:sky-view-lut",
      "primitive:raymarched-cloud-layer",
      "primitive:pyramid-bloom",
    ]);
    expect(items.get("example:realistic-ocean").uses).toHaveLength(6);
    expect(resolved.filter((id) => id.startsWith("primitive:"))).toHaveLength(7);
  });

  test("merges several roots, including a root another root already uses", () => {
    const { items } = ocean();
    expect(
      resolveClosure(
        ["primitive:microfacet-water", "example:realistic-ocean", "primitive:microfacet-water"],
        items
      )
    ).toEqual([
      "primitive:microfacet-water",
      "primitive:ggx-microfacet-brdf",
      "primitive:sky-view-lut",
      "example:realistic-ocean",
      "primitive:fft-ocean",
      "primitive:jacobian-foam",
      "primitive:raymarched-cloud-layer",
      "primitive:pyramid-bloom",
    ]);
    expect(resolveClosure(["primitive:jacobian-foam"], items)).toEqual(["primitive:jacobian-foam"]);
  });

  test("rejects an empty request, an unknown root, a broken edge and a cycle", () => {
    const { items } = catalogue({
      "primitive:a": { uses: ["primitive:b"] },
      "primitive:b": { uses: ["primitive:c"] },
      "primitive:c": { uses: ["primitive:a"] },
      "primitive:self": { uses: ["primitive:self"] },
      "primitive:dangling": { uses: ["primitive:gone"] },
    });
    const thrown = (run: () => unknown) => {
      try {
        run();
      } catch (error) {
        return error as RegistryError;
      }
      throw new Error("expected a rejection");
    };
    expect(thrown(() => resolveClosure([], items))).toMatchObject({ code: "VGPU-REGISTRY-USAGE", exitCode: 2 });
    const missing = thrown(() => resolveClosure(["primitive:nope"], items));
    expect(missing).toBeInstanceOf(RegistryError);
    expect(missing).toMatchObject({ code: "VGPU-REGISTRY-NOT-FOUND", exitCode: 3, details: { id: "primitive:nope" } });
    expect(thrown(() => resolveClosure(["primitive:dangling"], items))).toMatchObject({
      code: "VGPU-REGISTRY-INTEGRITY",
      exitCode: 5,
      details: { id: "primitive:gone", usedBy: "primitive:dangling" },
    });
    expect(thrown(() => resolveClosure(["primitive:b"], items))).toMatchObject({
      code: "VGPU-REGISTRY-INTEGRITY",
      exitCode: 5,
      details: { cycle: ["primitive:b", "primitive:c", "primitive:a", "primitive:b"] },
    });
    expect(thrown(() => resolveClosure(["primitive:self"], items))).toMatchObject({
      details: { cycle: ["primitive:self", "primitive:self"] },
    });
  });
});

describe("registry plan", () => {
  test("previews one deduplicated tree without writing or downloading files", async () => {
    const { items, source, calls, manifests } = ocean();
    const root = await temp();
    const destination = join(root, "src", "ocean");
    const plan = await pullRegistry({
      roots: ["example:realistic-ocean"],
      items,
      source,
      destination,
      dryRun: true,
    });
    expect(plan.roots).toEqual(["example:realistic-ocean"]);
    expect(plan.resolved).toHaveLength(8);
    expect(plan.files.map((file: any) => file.path)).toEqual([
      "examples/realistic-ocean/realistic-ocean.ts",
      "examples/realistic-ocean/realistic-ocean.wgsl",
      "examples/realistic-ocean/passes/water.wgsl",
      "examples/realistic-ocean/helpers.ts",
      "examples/realistic-ocean/README.md",
      "fft-ocean/fft-ocean.ts",
      "jacobian-foam/jacobian-foam.ts",
      "jacobian-foam/jacobian-foam.wgsl",
      "jacobian-foam/passes/accumulate.wgsl",
      "jacobian-foam/README.md",
      "microfacet-water/microfacet-water.ts",
      "ggx-microfacet-brdf/ggx-microfacet-brdf.wgsl",
      "ggx-microfacet-brdf/NOTICE.md",
      "sky-view-lut/sky-view-lut.ts",
      "raymarched-cloud-layer/raymarched-cloud-layer.ts",
      "pyramid-bloom/pyramid-bloom.ts",
    ]);
    const authored = manifests.get("primitive:jacobian-foam").files[2];
    expect(plan.files[8]).toEqual({
      path: "jacobian-foam/passes/accumulate.wgsl",
      role: "pass",
      size: authored.size,
      sha256: authored.sha256,
    });
    // Entry points are the requested items' own primary files, not their dependencies'.
    expect(plan.entrypoints).toEqual([
      "examples/realistic-ocean/realistic-ocean.ts",
      "examples/realistic-ocean/realistic-ocean.wgsl",
    ]);
    expect(plan.packages).toEqual(["@vgpu/wgsl", "vgpu"]);
    expect(plan.notices).toEqual(["GGX terms adapted under MIT; keep NOTICE.md."]);
    expect(plan.totals).toEqual({
      items: 8,
      files: 16,
      bytes: plan.files.reduce((sum: number, file: any) => sum + file.size, 0),
    });
    expect(plan).toMatchObject({
      conflicts: [],
      canApply: true,
      applyArgs: ["registry", "pull", "example:realistic-ocean", "--out", destination],
      destinationChecked: true,
      written: false,
    });
    expect(calls.manifest.sort()).toEqual([...plan.resolved].sort());
    expect(calls.file).toEqual([]);
    expect(await readdir(root)).toEqual([]);
  });

  test("lets an example and a primitive share a slug", async () => {
    const { items, source } = catalogue({
      "example:fft-ocean": { uses: ["primitive:fft-ocean"] },
      "primitive:fft-ocean": {},
    });
    const plan = await pullRegistry({ roots: ["example:fft-ocean"], items, source, dryRun: true });
    expect(plan.files.map((file: any) => file.path)).toEqual([
      "examples/fft-ocean/fft-ocean.ts",
      "fft-ocean/fft-ocean.ts",
    ]);
  });

  test("reports an occupied destination as a conflict and leaves it alone", async () => {
    const { items, source } = ocean();
    const root = await temp();
    const destination = join(root, "foam");
    await mkdir(destination);
    await writeFile(join(destination, "mine.ts"), "edited");
    const plan = await pullRegistry({
      roots: ["primitive:jacobian-foam"],
      items,
      source,
      destination,
      dryRun: true,
    });
    expect(plan.canApply).toBe(false);
    expect(plan).not.toHaveProperty("applyArgs");
    expect(plan.conflicts).toEqual([
      expect.objectContaining({ type: "destination-exists", message: expect.stringContaining(destination) }),
    ]);
    expect(plan.files).toHaveLength(4);
    expect(await tree(root)).toEqual(["foam/mine.ts"]);
    expect(await readFile(join(destination, "mine.ts"), "utf8")).toBe("edited");
  });

  test("without a destination it inspects no path and says so", async () => {
    const { items, source, calls } = ocean();
    inspections.count = 0;
    const plan = await pullRegistry({
      roots: ["primitive:jacobian-foam"],
      items,
      source,
      dryRun: true,
      platform: "win32",
    });
    expect(inspections.count).toBe(0);
    expect(plan).toMatchObject({ canApply: true, conflicts: [], destinationChecked: false, written: false });
    expect(plan).not.toHaveProperty("applyArgs");
    expect(plan).not.toHaveProperty("destination");
    expect(calls.file).toEqual([]);
    // The same request with a destination does look at the filesystem.
    await pullRegistry({
      roots: ["primitive:jacobian-foam"],
      items,
      source,
      dryRun: true,
      destination: join(await temp(), "foam"),
    });
    expect(inspections.count).toBeGreaterThan(0);
  });

  test("names a blocked dependency and its published reason", async () => {
    const { items, source, calls } = catalogue({
      "example:scene": { uses: ["primitive:restricted", "primitive:silent"] },
      "primitive:restricted": { canPull: false, blockedReason: "Model licence forbids redistribution" },
      "primitive:silent": { canPull: false },
    });
    const root = await temp();
    const request = { roots: ["example:scene"], items, source, destination: join(root, "scene") };
    const plan = await pullRegistry({ ...request, dryRun: true });
    expect(plan.canApply).toBe(false);
    expect(plan).not.toHaveProperty("applyArgs");
    expect(plan.conflicts).toEqual([
      expect.objectContaining({
        type: "blocked",
        id: "primitive:restricted",
        reason: "Model licence forbids redistribution",
      }),
      expect.objectContaining({ type: "blocked", id: "primitive:silent", reason: null }),
    ]);
    await expect(pullRegistry(request)).rejects.toMatchObject({
      code: "VGPU-REGISTRY-BLOCKED",
      exitCode: 5,
      details: { blocked: [{ id: "primitive:restricted", reason: "Model licence forbids redistribution" }, { id: "primitive:silent", reason: null }] },
    });
    expect(calls.file).toEqual([]);
    expect(await readdir(root)).toEqual([]);
  });

  test("reports a host it cannot write on, and refuses to pull there", async () => {
    const { items, source, calls } = ocean();
    const root = await temp();
    const request = {
      roots: ["primitive:jacobian-foam"],
      items,
      source,
      destination: join(root, "foam"),
      platform: "win32",
    };
    const plan = await pullRegistry({ ...request, dryRun: true });
    expect(plan).toMatchObject({ canApply: false, destinationChecked: false });
    expect(plan).not.toHaveProperty("applyArgs");
    expect(plan.conflicts).toEqual([expect.objectContaining({ type: "unsupported-platform", platform: "win32" })]);
    await expect(pullRegistry(request)).rejects.toMatchObject({ code: "VGPU-REGISTRY-FILESYSTEM", exitCode: 7 });
    expect(calls.file).toEqual([]);
    expect(await readdir(root)).toEqual([]);
  });
});

describe("registry plan validation", () => {
  const rejected = async (specs: Record<string, ItemSpec>, root: string, edit?: (c: ReturnType<typeof catalogue>) => void) => {
    const fixture = catalogue(specs);
    edit?.(fixture);
    const out = await temp();
    const request = { roots: [root], items: fixture.items, source: fixture.source, destination: join(out, "out") };
    const preview = await pullRegistry({ ...request, dryRun: true }).catch((error) => error);
    const applied = await pullRegistry(request).catch((error) => error);
    expect(applied).toBeInstanceOf(RegistryError);
    expect(preview).toMatchObject({ code: applied.code, exitCode: applied.exitCode });
    expect(fixture.calls.file).toEqual([]);
    expect(await readdir(out)).toEqual([]);
    return applied as RegistryError;
  };

  test.each([
    ["traversal", [["../escape.ts", "typescript"]]],
    ["absolute path", [["/etc/passwd", "asset"]]],
    ["backslash", [["a\\b.ts", "typescript"]]],
    ["case collision", [["Noise.wgsl", "wgsl"], ["noise.wgsl", "wgsl"]]],
    ["Unicode collision", [["caf\u00e9.ts", "source"], ["cafe\u0301.ts", "source"]]],
    ["file used as a directory", [["passes", "source"], ["passes/a.wgsl", "pass"]]],
    ["directories differing by case", [["Passes/a.wgsl", "pass"], ["passes/b.wgsl", "pass"]]],
    ["no files", []],
  ] as Array<[string, FileSpec[]]>)("rejects a manifest with %s", async (_label, files) => {
    expect(await rejected({ "primitive:bad": { files } }, "primitive:bad")).toMatchObject({
      code: "VGPU-REGISTRY-INTEGRITY",
      exitCode: 5,
    });
  });

  test("rejects a primitive that would take the reserved examples directory", async () => {
    expect(await rejected({ "primitive:examples": {} }, "primitive:examples")).toMatchObject({
      code: "VGPU-REGISTRY-INTEGRITY",
      exitCode: 5,
    });
  });

  test("rejects a manifest for another item, a bad digest and an unknown manifest version", async () => {
    const other = await rejected({ "primitive:a": {}, "primitive:b": {} }, "primitive:a", ({ manifests }) =>
      manifests.set("primitive:a", manifests.get("primitive:b"))
    );
    expect(other).toMatchObject({ code: "VGPU-REGISTRY-INTEGRITY", exitCode: 5 });
    const digestError = await rejected({ "primitive:a": {} }, "primitive:a", ({ manifests }) => {
      manifests.get("primitive:a").files[0].sha256 = "not-a-digest";
    });
    expect(digestError).toMatchObject({ code: "VGPU-REGISTRY-INTEGRITY", exitCode: 5 });
    const version = await rejected({ "primitive:a": {} }, "primitive:a", ({ manifests }) => {
      manifests.get("primitive:a").schemaVersion = 2;
    });
    expect(version).toMatchObject({
      code: "VGPU-REGISTRY-UNSUPPORTED",
      exitCode: 5,
      details: { id: "primitive:a", schemaVersion: 2, supported: [1] },
    });
  });
});

describe("registry pull", () => {
  test("writes the planned tree into a new directory and never overwrites it", async () => {
    const { items, source, contents } = ocean();
    const root = await temp();
    const destination = join(root, "src", "ocean");
    const request = { roots: ["example:realistic-ocean"], items, source, destination };
    const plan = await pullRegistry({ ...request, dryRun: true });
    const result = await pullRegistry(request);
    expect(result.files).toEqual(plan.files);
    expect(result).toMatchObject({
      roots: plan.roots,
      resolved: plan.resolved,
      entrypoints: plan.entrypoints,
      packages: plan.packages,
      notices: plan.notices,
      totals: plan.totals,
      conflicts: [],
      written: true,
      destinationChecked: true,
    });
    expect(result).not.toHaveProperty("applyArgs");
    expect(await tree(result.destination)).toEqual(plan.files.map((file: any) => file.path).sort());
    expect(await tree(root)).toEqual(plan.files.map((file: any) => `src/ocean/${file.path}`).sort());
    expect(new Uint8Array(await readFile(join(destination, "jacobian-foam/passes/accumulate.wgsl")))).toEqual(
      contents.get("primitive:jacobian-foam/passes/accumulate.wgsl")
    );
    for (const file of result.files)
      expect(digest(await readFile(join(destination, file.path)))).toBe(file.sha256);

    await writeFile(join(destination, "jacobian-foam/jacobian-foam.ts"), "my edit");
    const repeat = await pullRegistry({ ...request, dryRun: true });
    expect(repeat).toMatchObject({ canApply: false, conflicts: [{ type: "destination-exists" }] });
    await expect(pullRegistry(request)).rejects.toMatchObject({
      code: "VGPU-REGISTRY-DESTINATION-EXISTS",
      exitCode: 6,
    });
    expect(await readFile(join(destination, "jacobian-foam/jacobian-foam.ts"), "utf8")).toBe("my edit");
    expect(await readdir(join(root, "src"))).toEqual(["ocean"]);
  });

  test("requires a destination", async () => {
    const { items, source, calls } = ocean();
    await expect(pullRegistry({ roots: ["primitive:jacobian-foam"], items, source })).rejects.toMatchObject({
      code: "VGPU-REGISTRY-USAGE",
      exitCode: 2,
    });
    expect(calls.manifest).toEqual([]);
  });

  test("a corrupt byte writes nothing, not even the new parent directories", async () => {
    const { items, source, contents } = ocean();
    const root = await temp();
    const corrupt = contents.get("primitive:jacobian-foam/jacobian-foam.wgsl")!.slice();
    corrupt[0] ^= 1;
    contents.set("primitive:jacobian-foam/jacobian-foam.wgsl", corrupt);
    await expect(
      pullRegistry({ roots: ["primitive:jacobian-foam"], items, source, destination: join(root, "a", "b", "foam") })
    ).rejects.toMatchObject({
      code: "VGPU-REGISTRY-INTEGRITY",
      exitCode: 5,
      message: expect.stringContaining("jacobian-foam/jacobian-foam.wgsl"),
    });
    expect(await readdir(root)).toEqual([]);
  });

  test("a truncated file writes nothing", async () => {
    const { items, source, contents } = ocean();
    const root = await temp();
    contents.set("primitive:jacobian-foam/README.md", new Uint8Array());
    await expect(
      pullRegistry({ roots: ["primitive:jacobian-foam"], items, source, destination: join(root, "foam") })
    ).rejects.toMatchObject({ code: "VGPU-REGISTRY-INTEGRITY", exitCode: 5 });
    expect(await readdir(root)).toEqual([]);
  });

  test("a catalogue change reported by the source passes through and writes nothing", async () => {
    const { items, source } = ocean();
    const root = await temp();
    const changed = new RegistryError("VGPU-REGISTRY-INTEGRITY", "Content changed. Repeat the search.", 5);
    const file = source.file;
    source.file = async (item, entry, options) => {
      if (entry.path === "README.md") throw changed;
      return file(item, entry, options);
    };
    await expect(
      pullRegistry({ roots: ["example:realistic-ocean"], items, source, destination: join(root, "new", "ocean") })
    ).rejects.toBe(changed);
    expect(await readdir(root)).toEqual([]);
  });

  test("cancellation before and during the download writes nothing", async () => {
    const { items, source, calls } = ocean();
    const root = await temp();
    const request = { roots: ["example:realistic-ocean"], items, source, destination: join(root, "new", "ocean") };
    const before = new AbortController();
    const reason = new DOMException("cancelled", "AbortError");
    before.abort(reason);
    await expect(pullRegistry({ ...request, signal: before.signal })).rejects.toBe(reason);
    expect(calls.manifest).toEqual([]);

    const during = new AbortController();
    const file = source.file;
    source.file = async (item, entry, options) => {
      if (calls.file.length === 5) during.abort(reason);
      return file(item, entry, options);
    };
    await expect(pullRegistry({ ...request, signal: during.signal })).rejects.toBe(reason);
    expect(calls.file.length).toBeLessThan(16);
    expect(await readdir(root)).toEqual([]);
  });

  test("refuses a destination behind a symbolic link without writing through it", async () => {
    const { items, source, calls } = ocean();
    const root = await temp();
    const outside = await temp("registry-pull-outside-");
    await symlink(outside, join(root, "link"), "dir");
    const request = { roots: ["primitive:jacobian-foam"], items, source, destination: join(root, "link", "foam") };
    const plan = await pullRegistry({ ...request, dryRun: true });
    expect(plan.canApply).toBe(false);
    expect(plan.conflicts).toEqual([expect.objectContaining({ type: "unsafe-destination" })]);
    await expect(pullRegistry(request)).rejects.toMatchObject({ code: "VGPU-REGISTRY-FILESYSTEM", exitCode: 7 });
    expect(calls.file).toEqual([]);
    expect(await readdir(outside)).toEqual([]);
  });
});

describe("scoped download root", () => {
  test("plans and pulls a relative destination under the root", async () => {
    const { items, source } = ocean();
    const downloadRoot = await temp();
    const request = { roots: ["primitive:jacobian-foam"], items, source, destination: "vendor/foam", downloadRoot };
    const plan = await pullRegistry({ ...request, dryRun: true });
    expect(plan).toMatchObject({
      canApply: true,
      destination: join(downloadRoot, "vendor", "foam"),
      applyArgs: ["registry", "pull", "primitive:jacobian-foam", "--out", "vendor/foam"],
    });
    expect(await readdir(downloadRoot)).toEqual([]);
    const result = await pullRegistry(request);
    expect(await tree(downloadRoot)).toEqual(result.files.map((file: any) => `vendor/foam/${file.path}`).sort());
    await expect(pullRegistry(request)).rejects.toMatchObject({ exitCode: 6 });
  });

  test.each(["../escape", "..", "/tmp/escape", "a/../../escape", "a\\b", "C:/escape", "a/./b", "", "a\u202eb", "a\nb"])(
    "rejects destination %j before reading the registry",
    async (destination) => {
      const { items, source, calls } = ocean();
      const downloadRoot = await temp();
      for (const dryRun of [true, false]) {
        await expect(
          pullRegistry({ roots: ["primitive:jacobian-foam"], items, source, destination, downloadRoot, dryRun })
        ).rejects.toMatchObject({ code: "VGPU-REGISTRY-USAGE", exitCode: 2 });
      }
      expect(calls.manifest).toEqual([]);
      expect(await readdir(downloadRoot)).toEqual([]);
    }
  );

  test("refuses a symbolic link inside the root", async () => {
    const { items, source, calls } = ocean();
    const downloadRoot = await temp();
    const outside = await temp("registry-pull-outside-");
    await symlink(outside, join(downloadRoot, "vendor"), "dir");
    const request = { roots: ["primitive:jacobian-foam"], items, source, destination: "vendor/foam", downloadRoot };
    const plan = await pullRegistry({ ...request, dryRun: true });
    expect(plan).toMatchObject({ canApply: false, conflicts: [{ type: "unsafe-destination" }] });
    await expect(pullRegistry(request)).rejects.toMatchObject({ code: "VGPU-REGISTRY-FILESYSTEM", exitCode: 7 });
    expect(calls.file).toEqual([]);
    expect(await readdir(outside)).toEqual([]);
  });
});
