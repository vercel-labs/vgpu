// A small pnpm v9 lockfile and docs manifest, before and after `apps/docs` adds one dependency
// (`widget`, which brings `widget-core`). Shared by the web-only lane's policy tests.

/** A well-formed sha512 integrity (64 bytes), distinct per name. */
export function integrity(name) {
  return `sha512-${Buffer.alloc(64, name).toString("base64")}`;
}

export const baseManifest = JSON.stringify({
  name: "docs",
  private: true,
  dependencies: { react: "19.2.8" },
  devDependencies: { typescript: "^5.9.0" },
});

export const headManifest = JSON.stringify({
  name: "docs",
  private: true,
  dependencies: { react: "19.2.8", widget: "0.2.1" },
  devDependencies: { typescript: "^5.9.0" },
});

export const baseLockfile = `lockfileVersion: '9.0'

settings:
  autoInstallPeers: true
  excludeLinksFromLockfile: false

overrides:
  vite: ^6.4.3

importers:

  .:
    devDependencies:
      typescript:
        specifier: ^5.9.0
        version: 5.9.3

  apps/docs:
    dependencies:
      react:
        specifier: 19.2.8
        version: 19.2.8
    devDependencies:
      typescript:
        specifier: ^5.9.0
        version: 5.9.3

  packages/core:
    dependencies:
      tiny:
        specifier: ^1.0.0
        version: 1.0.0

packages:

  react@19.2.8:
    resolution: {integrity: ${integrity("react")}}
    engines: {node: '>=0.10.0'}

  tiny@1.0.0:
    resolution: {integrity: ${integrity("tiny")}}

  typescript@5.9.3:
    resolution: {integrity: ${integrity("typescript")}}
    hasBin: true

snapshots:

  react@19.2.8: {}

  tiny@1.0.0: {}

  typescript@5.9.3: {}
`;

export const headLockfile = baseLockfile
  .replace(
    `        version: 19.2.8
    devDependencies:`,
    `        version: 19.2.8
      widget:
        specifier: 0.2.1
        version: 0.2.1(react@19.2.8)
    devDependencies:`
  )
  .replace(
    `
snapshots:
`,
    `  widget-core@3.1.1:
    resolution: {integrity: ${integrity("widgetcore")}}

  widget@0.2.1:
    resolution: {integrity: ${integrity("widget")}}
    peerDependencies:
      react: '>=18'

snapshots:
`
  )
  .concat(`
  widget-core@3.1.1: {}

  widget@0.2.1(react@19.2.8):
    dependencies:
      react: 19.2.8
      widget-core: 3.1.1
    transitivePeerDependencies:
      - '@types/react'
`);

export const lockfileChange = {
  baseLockfile,
  headLockfile,
  baseManifest,
  headManifest,
};

export const lockfileChangedPaths = [
  "apps/docs/examples/new-example.tsx",
  "apps/docs/package.json",
  "pnpm-lock.yaml",
];
