import { Markdown } from "fumadocs-core/content";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { highlightCode } from "@/lib/shiki";

// An item's README, rendered on the server with the docs typography (`prose`). Fenced code is
// highlighted with the same shiki theme as the source viewer.
const LANGUAGES: Record<string, string> = {
  ts: "typescript",
  typescript: "typescript",
  tsx: "tsx",
  js: "javascript",
  json: "json",
  wgsl: "wgsl",
  sh: "bash",
  bash: "bash",
};

function textOf(node: ReactNode): string {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return "";
}

async function HighlightedPre({ children }: { children?: ReactNode }) {
  const code = isValidElement(children) ? (children as ReactElement<{ className?: string; children?: ReactNode }>) : null;
  const fence = /language-(\S+)/u.exec(code?.props.className ?? "")?.[1] ?? "";
  const html = await highlightCode(textOf(children), LANGUAGES[fence] ?? "text");
  return (
    <div
      className="not-prose my-4 overflow-auto rounded-lg border border-gray-200 bg-gray-100 p-4 text-sm leading-6 [&_code]:!bg-transparent [&_pre]:!m-0 [&_pre]:!bg-transparent [&_pre]:!p-0"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export function CatalogueReadme({ markdown }: { markdown: string }) {
  return (
    <div className="prose max-w-none [overflow-wrap:anywhere] [&_th]:whitespace-nowrap [&_table]:[overflow-wrap:normal] [&_table]:block [&_table]:overflow-x-auto [&_pre]:[overflow-wrap:normal]">
      <Markdown components={{ pre: HighlightedPre }}>{markdown}</Markdown>
    </div>
  );
}
