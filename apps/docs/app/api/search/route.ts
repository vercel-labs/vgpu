import { createSearchRoute } from "@vercel/geistdocs/routes/search";
import { config } from "@/lib/geistdocs/config";
import { createRegistrySearchSource } from "../../../lib/geistdocs/registry-search";
import { geistdocsSource } from "@/lib/geistdocs/source";

export const GET = createSearchRoute({
  config,
  sources: [geistdocsSource, createRegistrySearchSource(config)],
});
