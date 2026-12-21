import { registrySitemap } from "../../../lib/registry-markdown";
import { createSitemapMarkdownRoute } from "@vercel/geistdocs/routes/sitemap";
import { config } from "@/lib/geistdocs/config";
import { geistdocsSource } from "@/lib/geistdocs/source";

export const { GET, generateStaticParams, revalidate, dynamic } =
  createSitemapMarkdownRoute({
    config,
    sources: [{ source: geistdocsSource }],
    transform: async (text, { lang }) => `${text.trimEnd()}\n\n${await registrySitemap(lang)}\n`,
  });
