import type { ExampleRecord } from "./examples-registry";
import { portableExampleSource } from "./example-export";

function backtickFence(value: string, minimumLength: number): string {
  let longestRun = 0;
  for (const [run] of value.matchAll(/`+/gu)) {
    longestRun = Math.max(longestRun, run.length);
  }
  return "`".repeat(Math.max(minimumLength, longestRun + 1));
}

function inlineCode(value: string): string {
  const fence = backtickFence(value, 1);
  return `${fence}${value}${fence}`;
}

function fencedSource(code: string, language: string): string {
  const fence = backtickFence(code, 3);
  const normalizedCode = code.endsWith("\n") ? code : `${code}\n`;
  return `${fence}${language}\n${normalizedCode}${fence}`;
}

/** Files as one Markdown document, each under its name. */
export function buildSourceMarkdown(
  title: string,
  sources: readonly { readonly name: string; readonly lang: string; readonly code: string }[],
): string {
  const files = sources
    .map(
      ({ code, lang, name }) =>
        `## ${inlineCode(name)}\n\n${fencedSource(portableExampleSource(code), lang)}`,
    )
    .join("\n\n");

  return `# ${title} source

${files}
`;
}

export function buildExampleSourceMarkdown(example: ExampleRecord): string {
  return buildSourceMarkdown(example.meta.title, example.sources);
}
