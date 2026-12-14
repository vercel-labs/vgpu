export const PRODUCTION_SITE_ORIGIN = "https://vgpu.sh" as const;
export const CANARY_SITE_ORIGIN = "https://canary.vgpu.sh" as const;

type SiteEnv = Readonly<Record<string, string | undefined>>;

/**
 * `canary.vgpu.sh` is the Vercel branch domain for `canary` preview deployments. Those builds
 * describe unreleased APIs, so they link to themselves and stay out of search indexes. Every other
 * build, including PR previews, keeps the permanent apex origin.
 */
export function isCanarySiteEnv(env: SiteEnv): boolean {
  return env.VERCEL_ENV === "preview" && env.VERCEL_GIT_COMMIT_REF === "canary";
}

export function resolveSiteOrigin(env: SiteEnv): string {
  return isCanarySiteEnv(env) ? CANARY_SITE_ORIGIN : PRODUCTION_SITE_ORIGIN;
}

export const IS_CANARY_SITE = isCanarySiteEnv(process.env);
export const SITE_ORIGIN = resolveSiteOrigin(process.env);
export const SITE_NAME = "vgpu" as const;
export const SITE_DESCRIPTION = "The WebGPU library, designed for agents." as const;
export const SITE_OG_IMAGE_PATH = "/hero/og.webp" as const;
export const SITE_IDENTITY_URLS = [
  "https://github.com/vercel-labs/vgpu",
  "https://www.npmjs.com/package/vgpu",
] as const;

export function siteUrl(path = "/"): string {
  return new URL(path, SITE_ORIGIN).toString();
}

export function localizedSitePath(path: string, lang: string): string {
  return lang === "en" ? path : `/${lang}${path}`;
}

export function localizedSiteUrl(path: string, lang: string): string {
  return siteUrl(localizedSitePath(path, lang));
}

export const homepageDiscoveryLinkHeader = [
  `<${siteUrl("/index.md")}>; rel="alternate"; type="text/markdown"`,
  `<${siteUrl("/llms.txt")}>; rel="describedby"; type="text/markdown"`,
  `<${siteUrl("/sitemap.xml")}>; rel="sitemap"; type="application/xml"`,
  `<${siteUrl("/openapi.json")}>; rel="service-desc"; type="application/json"`,
  `<${siteUrl("/.well-known/api-catalog")}>; rel="api-catalog"; type="application/linkset+json"`,
].join(", ");

export const homepageLinkHeader = `<${siteUrl("/")}>; rel="canonical", ${homepageDiscoveryLinkHeader}`;
