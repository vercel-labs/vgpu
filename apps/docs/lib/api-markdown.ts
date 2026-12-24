import type { ApiEntry, ApiMember, ApiReference } from './registry-site';

/**
 * The API of an item as code an agent can read: declarations with their comments, in the order the page
 * shows them. It prints the same data as `components/item-api.tsx`.
 */
const indent = (text: string) => text.replace(/^/gmu, '  ');

function comment(text: string | undefined): string {
  if (!text) return '';
  return `${text.replace(/\n+/gu, '\n').replace(/^/gmu, '// ')}\n`;
}

function body(members: readonly ApiMember[], separator: string): string {
  const lines = members.map(({ signature, description }) => indent(`${comment(description)}${signature}${separator}`));
  return `{\n${lines.join('\n')}\n}`;
}

function typescript({ kind, name, signature, description, members }: ApiEntry): string {
  const head = comment(description);
  if (kind === 'function') return `${head}function ${members ? signature.replace('{ … }', () => body(members, ';')) : signature};`;
  if (kind === 'type') return members ? `${head}interface ${name} ${body(members, ';')}` : `${head}type ${signature};`;
  return `${head}const ${signature};`;
}

function wgsl({ kind, name, signature, description, members }: ApiEntry): string {
  const head = comment(description);
  if (kind === 'function') return `${head}fn ${signature}`;
  if (kind === 'type') return members ? `${head}struct ${name} ${body(members, ',')}` : `${head}alias ${signature};`;
  return `${head}const ${signature};`;
}

function language(title: string, fence: string, entries: readonly ApiEntry[], print: (entry: ApiEntry) => string): string[] {
  if (entries.length === 0) return [];
  const modules = [...new Set(entries.map((entry) => entry.module))].map((module) => `\`${module}\``).join(', ');
  return [`### ${title}\n\nExported by ${modules}.\n\n\`\`\`${fence}\n${entries.map(print).join('\n\n')}\n\`\`\``];
}

export function apiMarkdown(api: ApiReference): string {
  const code = language('TypeScript', 'ts', api.typescript, typescript);
  const shader = language('WGSL', 'wgsl', api.wgsl, wgsl);
  return (api.shaderFirst ? [...shader, ...code] : [...code, ...shader]).join('\n\n');
}
