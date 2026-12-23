import { wgslTurbopackRule } from "@vgpu/wgsl/next";
import { createMDX } from "fumadocs-mdx/next";
import type { NextConfig } from "next";
// Plain .mjs helper, shared with scripts/check-url-anchor-parity.mjs (which must
// run on bare node, with no TS toolchain), so the gate and the app can never
// disagree about what the redirect table is.
import { loadDocsRedirects } from "./lib/docs-redirects.mjs";
import { homepageLinkHeader, IS_CANARY_SITE } from "./lib/site";

const withMDX = createMDX();

const config: NextConfig = {
  // TGEIST-07 begin: examples cluster support (transpile + wgsl loader).
  // Keep this region distinct from `outputFileTracingIncludes` below, which
  // is owned by TGEIST-06 (examples API, Grupo A).
  transpilePackages: [
    "vgpu",
    "@vgpu/core",
    "@vgpu/wgsl",
    "@vgpu/wgsl-std",
    "@vgpu/adapter-mock",
    "@vgpu/adapter-node",
  ],

  turbopack: {
    rules: {
      "*.wgsl": wgslTurbopackRule(),
      "**/typegpu-liquid-glass/renderer.ts": {
        loaders: [
          {
            loader: "babel-loader",
            options: {
              presets: ["@babel/preset-typescript"],
              plugins: ["unplugin-typegpu/babel"],
            },
          },
        ],
        as: "*.js",
      },
    },
  },
  // TGEIST-07 end.

  experimental: {
    turbopackFileSystemCacheForDev: true,
    turbopackUseBuiltinBabel: false,
  },

  // ANCHOR TGEIST-06 (examples API transplant) -- this key is owned by that ticket alone; copied
  // literally, globs included, from the old app's next.config.mjs.
  // The examples API serves the prebuild-generated tree straight from the deployment, reading it
  // with fs at request time. Static tracing cannot see a path built at runtime, so these routes must
  // be told to bundle the ignored build output explicitly or every artifact 404s in production.
  // Keys are picomatch globs, not literal route paths, so a dynamic segment cannot be written
  // out: `[revision]` and `[...artifact]` would parse as character classes and match nothing.
  // `check:examples-api-tracing` fails the build if any artifact-backed route loses the tree.
  outputFileTracingIncludes: {
    "/*/{registry,examples,primitives,sitemap}.md": ["./generated/registry-api/index.json"],
    "/*/{examples,primitives}.md/*": [
      "./generated/registry-api/index.json",
      "./generated/registry-api/*/*/manifest.json",
      "./generated/registry-site/*/*.json",
    ],
    "/.well-known/vgpu-examples.json": ["./generated/examples-api/**/*"],
    "/api/examples/v1/latest.json": ["./generated/examples-api/**/*"],
    "/api/examples/v1/revisions/**": ["./generated/examples-api/**/*"],
    // The registry catalogue (scripts/generate-registry-api.mjs) is read the same way: by its own
    // catch-all route and, without a loopback request, by the hosted MCP.
    // Match the catch-all [...artifact] without treating brackets as a glob character class.
    "/api/registry/v1/*artifact*": ["./generated/registry-api/**/*"],
    "/api/registry/v1/search": ["./generated/registry-api/index.json"],
    "/api/mcp": ["./generated/examples-api/**/*", "./generated/registry-api/**/*"],
  },
  // The artifact reader probes from process.cwd() so it works in both monorepo and deployed
  // layouts. Next's static tracer consequently treats the whole app root as reachable unless the
  // routes exclude unrelated CDN assets. Keep the generated tree above and prevent large models,
  // videos, and images under public/ from being copied into every artifact-backed function.
  outputFileTracingExcludes: {
    // The Markdown pages need metadata, not preview assets or downloadable files.
    "/*/{registry,examples,primitives,sitemap}.md": ["./public/**/*", "./generated/registry-api/*/*/**/*"],
    "/*/{examples,primitives}.md/*": ["./public/**/*", "./generated/registry-api/*/*/files/**/*"],
    "/.well-known/vgpu-examples.json": ["./public/**/*"],
    "/api/examples/v1/latest.json": ["./public/**/*"],
    "/api/examples/v1/revisions/**": ["./public/**/*"],
    "/api/registry/v1/**": ["./public/**/*"],
    // Search only reads the index, never the generated source and manifests.
    "/api/registry/v1/search": ["./generated/registry-api/primitive/**/*", "./generated/registry-api/example/**/*"],
    "/api/mcp": ["./public/**/*"],
  },

  // ANCHOR TGEIST-12 (gate (d) of Decision 4). The table lives in
  // `lib/docs-redirects.mjs` — see the file header for why each family exists.
  // Short version: 7 live `/docs/guides/concepts-*` URLs that the new tree
  // consolidates under `/docs/concepts/*`, 4 section roots that prod serves and
  // the generated tree has no `index.md` for, and the whole pre-`/docs` URL
  // space (including the manifest-derived `/packages/<pkg>/<Symbol>` deep
  // links) ported from the app this one replaces. `next build` would happily
  // ship without any of them; `scripts/check-url-anchor-parity.mjs` will not.
  async redirects() {
    return loadDocsRedirects();
  },

  async headers() {
    return [
      {
        source: "/",
        headers: [
          {
            key: "Link",
            value: homepageLinkHeader,
          },
        ],
      },
      // Threads of WebAssembly share memory, which a browser only allows on an isolated page. This is
      // that one page: isolation breaks embeds and logins from other sites, so it must not spread.
      // Chrome isolates the preview frame by the last header alone. Safari needs the first two, and
      // only when the preview is opened by itself. Anywhere else the castle runs on one thread.
      {
        source: "/preview/examples/torchlit-castle",
        headers: [
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
          { key: "Document-Isolation-Policy", value: "isolate-and-require-corp" },
        ],
      },
      // And its workers, whose scripts have to agree with the page. The castle is the only page here
      // that starts bundled workers, and on anything but a worker's script these headers do nothing. A
      // local build serves them from /_next/static/chunks, and Vercel from /_next/static/immutable/chunks.
      {
        source: "/_next/static/:folder*/:name(turbopack-worker-.*)",
        headers: [
          { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
          { key: "Document-Isolation-Policy", value: "isolate-and-require-corp" },
        ],
      },
      // canary.vgpu.sh documents unreleased APIs; robots.txt blocks crawling and this header keeps
      // any page reached through an outside link out of search indexes.
      ...(IS_CANARY_SITE
        ? [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }]
        : []),
    ];
  },

  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "placehold.co",
      },
    ],
  },
};

export default withMDX(config);
