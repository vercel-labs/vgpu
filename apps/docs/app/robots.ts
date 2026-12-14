import type { MetadataRoute } from "next";
import { IS_CANARY_SITE, siteUrl } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  // canary.vgpu.sh documents unreleased APIs; keep it out of search results.
  if (IS_CANARY_SITE) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }

  return {
    rules: {
      userAgent: "*",
      allow: "/",
    },
    sitemap: siteUrl("/sitemap.xml"),
  };
}
