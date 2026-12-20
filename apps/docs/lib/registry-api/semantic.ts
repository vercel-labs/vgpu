import { embed, embedMany, gateway } from 'ai';

export type SearchItem = {
  id: string;
  kind: 'example' | 'primitive';
  title: string;
  summary: string;
  aliases: string[];
  tags: string[];
  category: string;
  canPull: boolean;
  blockedReason?: string;
};

const model = () => gateway.embeddingModel('openai/text-embedding-3-small');

function normalize(vector: number[]) {
  const length = Math.hypot(...vector);
  if (!Number.isFinite(length) || !length) throw new Error('Invalid embedding');
  return Float32Array.from(vector, (value) => value / length);
}

async function buildIndex(items: SearchItem[]) {
  const { embeddings } = await embedMany({
    model: model(),
    values: items.map((i) => [i.title, i.summary, ...i.aliases, ...i.tags].join('. ')),
    maxRetries: 0,
    abortSignal: AbortSignal.timeout(6000),
  });
  if (embeddings.length !== items.length) throw new Error('Incomplete embeddings');
  return embeddings.map(normalize);
}

// One catalogue per immutable deployment. Never cache query text or query vectors.
// This warm-instance guard limits bursts; it isn't a distributed billing cap.
export function createSemanticSearch(items: SearchItem[]) {
  let index: ReturnType<typeof buildIndex> | undefined;
  let retryAt = 0;
  let windowEnd = 0;
  let remaining = 0;
  let active = 0;
  return async (query: string, eligible: Set<string>, signal: AbortSignal) => {
    signal.throwIfAborted();
    if (process.env.VGPU_REGISTRY_SEMANTIC === 'off') return null;
    const now = Date.now();
    if (now >= windowEnd) {
      remaining = 60;
      windowEnd = now + 60_000;
    }
    if (now < retryAt || active >= 8 || !remaining) return null;
    remaining--;
    active++;
    try {
      index ??= buildIndex(items).catch((error) => {
        index = undefined;
        retryAt = Date.now() + 60_000;
        throw error;
      });
      const vectors = await index;
      signal.throwIfAborted();
      const { embedding } = await embed({
        model: model(),
        value: query,
        maxRetries: 0,
        abortSignal: AbortSignal.any([signal, AbortSignal.timeout(3000)]),
      });
      const unit = normalize(embedding);
      const ranked = items.flatMap((item, i) => {
        if (!eligible.has(item.id)) return [];
        const vector = vectors[i];
        if (vector.length !== unit.length) throw new Error('Embedding dimension mismatch');
        const score = vector.reduce((sum, value, j) => sum + value * unit[j], 0);
        return score >= 0.3 ? [{ id: item.id, score }] : [];
      });
      // Nearest neighbours always exist, even for unrelated requests. Only offer
      // strong matches close to the leader, never pad a list to the requested size.
      ranked.sort((a, b) => b.score - a.score);
      return ranked
        .slice(0, 3)
        .filter((hit) => hit.score >= ranked[0].score - 0.1)
        .map((hit) => hit.id);
    } finally {
      active--;
    }
  };
}
