// Plain JavaScript on purpose. publish packs this path as a normal file, and
// Turbopack parses .js as ECMAScript. A symlink to identity.dev.ts (or that
// file's `import type`) fails the host build with "Parsing ecmascript source
// code failed". Keep the viewer in sync with identity.dev.ts.

export const DEV_VIEWER = {
  sub: "user:dev",
  email: "dev@example.com",
  name: "Dev Viewer",
};
