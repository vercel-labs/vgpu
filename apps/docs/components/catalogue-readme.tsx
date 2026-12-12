import { Markdown } from "fumadocs-core/content";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import styles from "./catalogue-readme.module.css";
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
  const code = isValidElement(children)
    ? (children as ReactElement<{ className?: string; children?: ReactNode }>)
    : null;
  const fence = /language-(\S+)/u.exec(code?.props.className ?? "")?.[1] ?? "";
  const html = await highlightCode(textOf(children), LANGUAGES[fence] ?? "text");
  return (
    <div className={`not-prose ${styles.code}`} tabIndex={0} dangerouslySetInnerHTML={{ __html: html }} />
  );
}

export function CatalogueReadme({ markdown }: { markdown: string }) {
  return (
    <div className={`prose max-w-none ${styles.readme}`}>
      <Markdown
        components={{
          pre: HighlightedPre,
          table: ({ children }) => (
            <div className="overflow-x-auto">
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {markdown}
      </Markdown>
    </div>
  );
}
