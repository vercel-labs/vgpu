import { expect, it } from 'vitest';
import { fileTree } from './file-tree';

it('groups paths into folders, folders first and both by name', () => {
  expect(fileTree(['scene.ts', 'passes/solid.wgsl', 'demo/live.ts', 'floor.wgsl', 'passes/light.wgsl', 'demo/shaders/a.wgsl'])).toEqual({
    name: '',
    folders: [
      {
        name: 'demo',
        folders: [{ name: 'shaders', folders: [], files: [{ name: 'a.wgsl', path: 'demo/shaders/a.wgsl' }] }],
        files: [{ name: 'live.ts', path: 'demo/live.ts' }],
      },
      {
        name: 'passes',
        folders: [],
        files: [
          { name: 'light.wgsl', path: 'passes/light.wgsl' },
          { name: 'solid.wgsl', path: 'passes/solid.wgsl' },
        ],
      },
    ],
    files: [
      { name: 'floor.wgsl', path: 'floor.wgsl' },
      { name: 'scene.ts', path: 'scene.ts' },
    ],
  });
});
