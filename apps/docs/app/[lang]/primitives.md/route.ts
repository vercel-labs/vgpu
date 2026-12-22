import { translations } from "../../../geistdocs";
import { registryIndex } from "../../../lib/registry-markdown";

export const revalidate = false;
export const generateStaticParams = () => Object.keys(translations).map((lang) => ({ lang }));

export async function GET(_request: Request, { params }: { params: Promise<{ lang: string }> }) {
  return registryIndex((await params).lang, "primitive");
}
