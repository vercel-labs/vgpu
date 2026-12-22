import { applyMarkdownHeaders } from "@vercel/agent-readability";
import { homepageDiscoveryLinkHeader, siteUrl } from "../../../lib/site";

export const revalidate = false;

export const homepageMarkdown = `# vgpu

vgpu is the WebGPU library designed for agents: one small, composable API for browser canvases, headless Node.js, and serverless runtimes.

## Install

\`\`\`bash
pnpm add vgpu
\`\`\`

Run the CLI without installing it globally:

\`\`\`bash
npx vgpu
\`\`\`

Use the installed CLI: \`npx vgpu docs cat getting-started.md\` for setup, \`npx vgpu docs find <symbol>\` for API details. If \`npx vgpu --help\` lists \`registry\`, run \`npx vgpu registry search <effect>\` for a reusable primitive or a complete scene. Search one technique at a time. For older CLIs browse [the registry](/registry.md).

## Start here

- [Documentation](/docs)
- [Getting started](/docs/get-started)
- [CLI reference](/docs/cli)
- [MCP reference](/docs/mcp)
- [Registry](/registry.md)
- [Primitives](/primitives.md)
- [Interactive examples](/examples.md)
- [Examples API reference](/docs/examples-api)

Agents can connect directly to the hosted, read-only MCP server at [/api/mcp](/api/mcp). The existing tokenless, read-only examples discovery API is available at [/.well-known/vgpu-examples.json](/.well-known/vgpu-examples.json), with its OpenAPI 3.1 description at [/openapi.json](/openapi.json).

## Agent resources

- [Agent readiness manifest](/agents.md)
- [Agent documentation index](/llms.txt)
- [Complete documentation export](/llms-full.txt)
- [Markdown sitemap](/sitemap.md)
- [XML sitemap](/sitemap.xml)

Source is available on [GitHub](https://github.com/vercel-labs/vgpu), and the package is published as [vgpu on npm](https://www.npmjs.com/package/vgpu).
`;

export function GET(): Response {
  const headers = applyMarkdownHeaders(
    new Headers({ "Content-Type": "text/markdown; charset=utf-8" }),
    { canonicalUrl: siteUrl("/") },
  );
  headers.append("Link", homepageDiscoveryLinkHeader);
  return new Response(homepageMarkdown, { headers });
}
