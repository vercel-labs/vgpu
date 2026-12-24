/**
 * An item's README, split into the parts its page shows in different places. Every README follows the
 * order in `registry/README.md` (primitives) or `agents.md` (examples), and `pnpm registry:check`
 * enforces it, so a heading is enough to find a part.
 */
export interface ItemReadme {
  /** The sentences under the title. */
  readonly lead: string;
  /** `## Use`: the code a reader needs first. Primitives only. */
  readonly use?: string;
  /** `## Options`, or `## Controls` for an example. */
  readonly options?: string;
  /** `## How it works`. Examples only. */
  readonly howItWorks?: string;
  /** `## Resize and cleanup`. */
  readonly cleanup?: string;
  /** `## Keep in mind`. */
  readonly notes?: string;
}

/** Sections the page gives in another form: commands of its own, cards, and a check for contributors. */
const ELSEWHERE = new Set(['Run', 'Uses', 'Check']);

function partOf(heading: string): Exclude<keyof ItemReadme, 'lead'> | undefined {
  if (heading === 'Use') return 'use';
  if (/^(?:Options|Controls)\b/u.test(heading)) return 'options';
  if (heading === 'How it works') return 'howItWorks';
  if (heading === 'Resize and cleanup') return 'cleanup';
  if (heading === 'Keep in mind') return 'notes';
  return undefined;
}

/** Splits a README without its title. Throws on a heading the page would otherwise lose. */
export function splitReadme(markdown: string): ItemReadme {
  const parts: Record<string, string> = {};
  let current: string | undefined = 'lead';
  let fenced = false;
  const lines = new Map<string, string[]>([['lead', []]]);
  for (const line of markdown.split(/\r?\n/u)) {
    if (/^\s*(?:```|~~~)/u.test(line)) fenced = !fenced;
    const heading = fenced ? undefined : /^## (.+?)\s*$/u.exec(line)?.[1];
    if (heading) {
      current = partOf(heading);
      if (!current && !ELSEWHERE.has(heading)) throw new Error(`The item page has no place for the README section "${heading}".`);
      if (current) lines.set(current, []);
    } else if (current) lines.get(current)?.push(line);
  }
  for (const [part, body] of lines) {
    const text = body.join('\n').trim();
    if (text || part === 'lead') parts[part] = text;
  }
  return parts as unknown as ItemReadme;
}
