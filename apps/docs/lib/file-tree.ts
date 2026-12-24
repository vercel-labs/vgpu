export interface TreeFolder {
  readonly name: string;
  readonly folders: readonly TreeFolder[];
  readonly files: readonly { readonly name: string; readonly path: string }[];
}

/** Paths as folders and files, folders first, both by name. */
export function fileTree(paths: readonly string[], name = '', prefix = ''): TreeFolder {
  const inside = paths.filter((path) => path.startsWith(prefix)).map((path) => path.slice(prefix.length));
  const folders = [...new Set(inside.filter((path) => path.includes('/')).map((path) => path.slice(0, path.indexOf('/'))))].sort();
  const files = inside.filter((path) => !path.includes('/')).sort();
  return {
    name,
    folders: folders.map((folder) => fileTree(paths, folder, `${prefix}${folder}/`)),
    files: files.map((file) => ({ name: file, path: `${prefix}${file}` })),
  };
}
