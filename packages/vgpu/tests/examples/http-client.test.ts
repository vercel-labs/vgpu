import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { createExamplesService } from "../../lib/examples/service.js";
import { ExamplesClient } from "../../lib/examples/client.js";
import { ExamplesCache } from "../../lib/examples/cache.js";
import { aggregateSha256, sha256 } from "../../lib/examples/hashing.js";
import { requestBytes } from "../../lib/examples/http.js";
import { EXAMPLES_SCHEMA_SHA256 } from "../../lib/examples/contracts.js";

const revision = "1".repeat(64);
const source = Buffer.from("export const answer = 42;\n");
const cleanup: (() => Promise<void>)[] = [];
afterEach(async () => { while (cleanup.length) await cleanup.pop()!(); });

async function fixture(change: Record<string, unknown> = {}) {
  const requests: string[] = [];
  let origin = "", discovery: Buffer, pointer: Buffer, indexBytes: Buffer, manifestBytes: Buffer;
  const server = createServer((req, res) => {
    requests.push(req.url!);
    const send = (body: Buffer, type = "application/json; charset=utf-8", etag?: string) => { res.setHeader("content-type", change.wrongType ? "text/html" : type); if(etag)res.setHeader("etag",etag); res.end(body); };
    if (req.url === "/.well-known/vgpu-examples.json") { if(change.etag&&req.headers["if-none-match"]==='"discovery"'){res.statusCode=304;res.setHeader("etag",'"discovery"');return res.end()} return send(change.oversize ? Buffer.alloc(32769) : discovery,undefined,change.etag?'"discovery"':undefined); }
    if (req.url === "/api/examples/v1/latest.json") return send(pointer);
    if (req.url === `/examples/v1/revisions/${revision}/index.json` || req.url === `/api/examples/v1/revisions/${revision}/index.json`) { const tag=`"${sha256(indexBytes)}"`;if(change.etag&&req.headers["if-none-match"]===tag){res.statusCode=304;res.setHeader("etag",tag);return res.end()}return send(indexBytes,undefined,change.etag?tag:undefined); }
    if (req.url?.endsWith("/manifest.json")) return send(manifestBytes);
    if (req.url?.endsWith("/example.ts.raw")) { if(change.truncateFile){res.setHeader("content-type","text/typescript");res.setHeader("content-length",source.length+10);res.write(source.subarray(0,4));return setImmediate(()=>res.destroy());} return send(change.badFile ? Buffer.concat([source, Buffer.from("x")]) : source, "text/typescript"); }
    res.statusCode = 404; res.end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(server.address() as any).port}`;
  const file = { path: "example.ts", contentType: "text/typescript", size: source.length, sha256: sha256(source), url: `${origin}/examples/v1/revisions/${revision}/examples/raymarched-fractal/files/example.ts.raw` };
  const manifest: any = { schemaVersion: 1, contractId: "vgpu-examples/v1", revision, id: "raymarched-fractal", title: "Raymarched fractal", description: "Sierpinski raymarch", tags: ["raymarching"], capabilities: ["hdr"], aggregateSha256: "", files: [file] };
  manifest.aggregateSha256 = aggregateSha256(manifest);
  manifestBytes = Buffer.from(JSON.stringify(manifest));
  const entry = { id: manifest.id, title: manifest.title, description: manifest.description, tags: manifest.tags, capabilities: manifest.capabilities, fileCount: 1, aggregateSha256: manifest.aggregateSha256, manifestUrl: `${origin}/examples/v1/revisions/${revision}/examples/${manifest.id}/manifest.json`, manifestSha256: sha256(manifestBytes) };
  indexBytes = Buffer.from(JSON.stringify({ schemaVersion: 1, contractId: "vgpu-examples/v1", revision, source: { repository: "repo", gitCommit: "commit" }, examples: [entry] }));
  pointer = Buffer.from(JSON.stringify({ schemaVersion: 1, contractId: "vgpu-examples/v1", revision, indexUrl: `${origin}/examples/v1/revisions/${revision}/index.json`, indexSha256: sha256(indexBytes) }));
  const contracts:any[]=[
    { id: "vgpu-examples/v2", schemaSha256: "2".repeat(64), status: "active", minimumCliVersion: "0.1.0", indexUrl: `${origin}/api/examples/v2/latest.json` },
    { id: "vgpu-examples/v1", schemaSha256: change.schema ?? EXAMPLES_SCHEMA_SHA256, status: change.status ?? "active", minimumCliVersion: change.minimum ?? "0.1.0", indexUrl: change.foreignIndexUrl ? "https://vgpu.sh/api/examples/v1/latest.json" : `${origin}/api/examples/v1/latest.json` },
  ];if(change.duplicate)contracts.push({...contracts[1],status:"revoked"});discovery = Buffer.from(JSON.stringify({ protocol: "vgpu-examples", discoveryVersion: 1, contracts }));
  cleanup.push(() => new Promise<void>((resolve, reject) => server.close((e) => e ? reject(e) : resolve())));
  return { origin, requests, poisonPointer(){ pointer=Buffer.from(JSON.stringify({schemaVersion:1,contractId:"vgpu-examples/v1",revision,indexUrl:`${origin}/examples/v1/revisions/${revision}/index.json`,indexSha256:"f".repeat(64)})); } };
}
async function testEnv() { const root = await mkdtemp(join(tmpdir(), "examples-cache-")); cleanup.push(() => rm(root, { recursive: true, force: true })); return { VGPU_CACHE_DIR: root } as any; }

test("ExamplesClient propagates external cancellation through discovery without rewriting the AbortError", async () => {
  const root = await mkdtemp(join(tmpdir(), "examples-cancel-"));
  cleanup.push(() => rm(root, { recursive: true, force: true }));
  const controller = new AbortController();
  const hangingFetch: typeof fetch = (_input, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
  });
  const client = new ExamplesClient({
    baseUrl: "http://127.0.0.1:1",
    fetchImpl: hangingFetch,
    cache: new ExamplesCache(root, { persistent: false }),
    timeoutMs: 100,
  });

  const request = client.getIndex({ signal: controller.signal });
  controller.abort();

  await expect(request).rejects.toBe(controller.signal.reason);
});

test("requestBytes rejects cancellation that races with a valid 304 response", async () => {
  const controller = new AbortController();
  const cancellation = new DOMException("cancelled after response", "AbortError");
  const etag = '"cached"';
  const fetchImpl: typeof fetch = async () => {
    controller.abort(cancellation);
    return new Response(null, { status: 304, headers: { etag } });
  };

  const request = requestBytes("https://vgpu.sh/cached.json", {
    fetchImpl,
    limit: 1024,
    contentTypes: ["application/json"],
    etag,
    signal: controller.signal,
  });

  await expect(request).rejects.toBe(cancellation);
});

test("requestBytes rejects a timeout that races with a valid 304 response", async () => {
  const etag = '"cached"';
  const fetchImpl: typeof fetch = async (_input, init) => {
    await new Promise<void>((resolve) => {
      init?.signal?.addEventListener("abort", () => resolve(), { once: true });
    });
    return new Response(null, { status: 304, headers: { etag } });
  };

  const request = requestBytes("https://vgpu.sh/slow-cached.json", {
    fetchImpl,
    limit: 1024,
    contentTypes: ["application/json"],
    etag,
    timeoutMs: 1,
  });

  await expect(request).rejects.toMatchObject({
    code: "VGPU-EXAMPLES-NETWORK",
    message: "Request timed out: https://vgpu.sh/slow-cached.json",
  });
});

test("requestBytes rejects when a timed-out body closes without surfacing an AbortError", async () => {
  const fetchImpl: typeof fetch = async (_input, init) => new Response(new ReadableStream({
    start(controller) {
      init?.signal?.addEventListener("abort", () => controller.close(), { once: true });
    },
  }), { headers: { "content-type": "application/json" } });

  const request = requestBytes("https://vgpu.sh/slow-body.json", {
    fetchImpl,
    limit: 1024,
    contentTypes: ["application/json"],
    timeoutMs: 1,
  });

  await expect(request).rejects.toMatchObject({
    code: "VGPU-EXAMPLES-NETWORK",
    message: "Truncated or timed out response: https://vgpu.sh/slow-body.json",
  });
});

async function client(origin: string, platform = process.platform, cliVersion = "0.1.6") {
  const cache = new ExamplesCache((await testEnv()).VGPU_CACHE_DIR, { platform });
  return new ExamplesClient({ baseUrl: origin, cliVersion, cache });
}

const read = { operation: "read", id: "raymarched-fractal", path: "example.ts" };

test("selects v1 beside v2, searches a revision without source fetch, then reads verified bytes", async () => {
  const f = await fixture();
  const service = createExamplesService({ source: await client(f.origin) });
  const result = await service.execute({ operation: "search", query: "raymarching", revision });
  expect(result.results[0].id).toBe(read.id);
  expect(f.requests.some((path) => path.endsWith(".raw"))).toBe(false);
  expect(await service.execute(read)).toMatchObject({ content: source.toString() });
  const offline = service.execute({ operation: "show", id: read.id, offline: true });
  if (process.platform === "linux") await expect(offline).resolves.toHaveProperty("lastVerifiedAt");
  else await expect(offline).rejects.toMatchObject({ code: "VGPU-EXAMPLES-NETWORK" });
});

test.each(["darwin", "win32"] as const)("reads online but rejects offline snapshots on %s", async platform => {
  const f = await fixture();
  const service = createExamplesService({ source: await client(f.origin, platform) });
  expect(await service.execute(read)).toMatchObject({ content: source.toString() });
  const before = f.requests.length;
  await expect(service.execute({ ...read, offline: true })).rejects.toMatchObject({
    code: "VGPU-EXAMPLES-NETWORK", message: expect.stringContaining(platform === "win32" ? "Windows" : "macOS"),
  });
  expect(f.requests).toHaveLength(before);
});

test("conditionally revalidates with 304 and rejects a 304 when the pointer hash changes", async () => {
  const f = await fixture({ etag: true });
  const api = await client(f.origin);
  await api.getIndex({});
  await api.getIndex({});
  f.poisonPointer();
  await expect(api.getIndex({})).rejects.toMatchObject({ code: "VGPU-EXAMPLES-INTEGRITY" });
});

test.each([
  [{ status: "revoked" }, "VGPU-EXAMPLES-INCOMPATIBLE-API"],
  [{ schema: "0".repeat(64) }, "VGPU-EXAMPLES-INCOMPATIBLE-API"],
  [{ minimum: "99.0.0" }, "VGPU-EXAMPLES-CLI-TOO-OLD"],
  [{ duplicate: true }, "VGPU-EXAMPLES-INTEGRITY"],
  // #255: revocation precedes the version gate; the version gate precedes the origin check.
  [{ foreignIndexUrl: true, minimum: "99.0.0" }, "VGPU-EXAMPLES-CLI-TOO-OLD"],
  [{ foreignIndexUrl: true }, "VGPU-EXAMPLES-INTEGRITY"],
  [{ status: "revoked", minimum: "99.0.0" }, "VGPU-EXAMPLES-INCOMPATIBLE-API"],
  [{ status: "revoked", minimum: "99.0.0", foreignIndexUrl: true }, "VGPU-EXAMPLES-INCOMPATIBLE-API"],
] as const)("fails discovery before fetching index: %j", async (change, code) => {
  const f = await fixture(change);
  await expect((await client(f.origin)).getIndex({})).rejects.toMatchObject({ code, exitCode: 5 });
  expect(f.requests).toEqual(["/.well-known/vgpu-examples.json"]);
});

test("#255: deprecated warning still precedes CLI-TOO-OLD, not masked by the reorder", async () => {
  const f = await fixture({ status: "deprecated", minimum: "99.0.0" });
  const warnings: string[] = [];
  const client = new ExamplesClient({ baseUrl: f.origin, cliVersion: "0.1.6", warn: (msg: string) => warnings.push(msg) });
  await expect(client.handshake()).rejects.toMatchObject({ code: "VGPU-EXAMPLES-CLI-TOO-OLD" });
  expect(warnings).toEqual(["Warning: vgpu-examples/v1 is deprecated.\n"]);
});

test("#255: --revision does not bypass the trust check in handshake()", async () => {
  const f = await fixture({ foreignIndexUrl: true });
  await expect((await client(f.origin)).getIndex({ revision })).rejects.toMatchObject({ code: "VGPU-EXAMPLES-INTEGRITY" });
});

test("uses SemVer prerelease precedence for the minimum CLI kill switch", async () => {
  const prerelease = await fixture({ minimum: "0.1.6" });
  await expect((await client(prerelease.origin, process.platform, "0.1.6-beta.1")).getIndex({}))
    .rejects.toMatchObject({ code: "VGPU-EXAMPLES-CLI-TOO-OLD" });
  const release = await fixture({ minimum: "0.1.6-beta.1" });
  await expect((await client(release.origin)).getIndex({})).resolves.toHaveProperty("index");
});

test.each([
  [{ truncateFile: true }, 4], [{ oversize: true }, 5], [{ wrongType: true }, 5], [{ badFile: true }, 5],
] as const)("never returns partial or unverified content: %j", async (change, exitCode) => {
  const f = await fixture(change);
  const service = createExamplesService({ source: await client(f.origin) });
  await expect(service.execute(read)).rejects.toMatchObject({ exitCode });
});
