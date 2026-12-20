import { createServer } from "node:http";
import { searchRegistry } from "../lib/registry/search.js";
import { sha256 } from "../lib/examples/hashing.js";

export const registryFixtureSource = "export const foam = 1;\nfoam.encode(frame);\n";

/** One primitive and the scene that uses it, in the /api/registry/v1 layout, for transport tests. */
export function registryFixtureObjects() {
  const objects = new Map<string, Buffer>();
  const code = Buffer.from(registryFixtureSource);
  const items = [
    { id: "primitive:foam", uses: [] as string[], aliases: ["whitecaps"], exports: ["createFoam"] },
    { id: "example:sea", uses: ["primitive:foam"], aliases: [] as string[], exports: [] as string[] },
  ].map(({ id, uses, aliases, exports }) => {
    const [kind, slug] = id.split(":");
    objects.set(`${kind}/${slug}/files/main.ts.raw`, code);
    const manifest = Buffer.from(JSON.stringify({
      schemaVersion: 1,
      id,
      description: "Transport fixture",
      packages: ["vgpu"],
      inputs: [],
      integration: [],
      notices: [],
      files: [{ path: "main.ts", role: "typescript", size: code.byteLength, sha256: sha256(code) }],
    }));
    objects.set(`${kind}/${slug}/manifest.json`, manifest);
    return {
      id, kind, slug, title: slug, summary: "Water", category: "water",
      aliases, exports, uses, tags: [], canPull: true, manifestSha256: sha256(manifest),
    };
  });
  objects.set("index.json", Buffer.from(JSON.stringify({ schemaVersion: 1, vgpuVersion: "0.0.0-fixture", items })));
  return objects;
}

export async function startRegistryFixture() {
  const objects = registryFixtureObjects();
  const requests: string[] = [];
  const server = createServer(async (request, response) => {
    const prefix = "/api/registry/v1/";
    const path = request.url?.startsWith(prefix) ? request.url.slice(prefix.length) : undefined;
    const body = request.method === "GET" && path ? objects.get(path) : undefined;
    requests.push(`${request.method} ${request.url}`);
    if (request.method === "POST" && path === "search") {
      let input = "";
      for await (const chunk of request) input += chunk;
      const { schemaVersion, vgpuVersion, items } = JSON.parse(objects.get("index.json")!.toString());
      const page = searchRegistry(JSON.parse(input), new Map(items.map((item: {id: string}) => [item.id, item])));
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify({schemaVersion, vgpuVersion, match: "keyword", ...page}));
      return;
    }
    if (!body) {
      response.statusCode = 404;
      response.end();
      return;
    }
    response.setHeader("content-type", path!.endsWith(".raw") ? "application/octet-stream" : "application/json");
    response.setHeader("content-length", String(body.byteLength));
    response.end(body);
  });
  await new Promise<void>((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
  const address = server.address();
  return {
    origin: `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`,
    requests,
    close: () => new Promise<void>((resolveClose) => server.close(() => resolveClose())),
  };
}
