import { expect, it, vi } from 'vitest';
import { apiMarkdown } from './api-markdown';

vi.mock('server-only', () => ({}));

it('prints declarations an agent can call, with their comments', () => {
  const markdown = apiMarkdown({
    shaderFirst: false,
    typescript: [
      { name: 'createFoam', kind: 'function', module: './foam', signature: 'createFoam(gpu: Gpu): Promise<{ … }>', description: 'Compiles the passes.', members: [{ signature: 'dispose(): void' }] },
      { name: 'FoamOptions', kind: 'type', module: './foam', signature: 'FoamOptions', members: [{ signature: 'decay?: number', description: 'Seconds. Default 2.' }] },
      { name: 'SIZE', kind: 'value', module: './foam', signature: 'SIZE = 256' },
    ],
    wgsl: [{ name: 'foamAt', kind: 'function', module: './foam.wgsl', signature: 'foamAt(p: vec2f) -> f32' }],
  });

  expect(markdown).toBe(`### TypeScript

Exported by \`./foam\`.

\`\`\`ts
// Compiles the passes.
function createFoam(gpu: Gpu): Promise<{
  dispose(): void;
}>;

interface FoamOptions {
  // Seconds. Default 2.
  decay?: number;
}

const SIZE = 256;
\`\`\`

### WGSL

Exported by \`./foam.wgsl\`.

\`\`\`wgsl
fn foamAt(p: vec2f) -> f32
\`\`\``);
});
