# 0006: Toolchain versions

- Status: Accepted
- Date: 2026-12-21

## Context

Current versions as of December 2026: Node 24 LTS, pnpm 10, Vite 8, Vitest 5, React 19,
ESLint 10. TypeScript 7 (the native Go compiler) is out, but `typescript-eslint` 8.76
supports TypeScript only up to `<6.1`.

## Decision

- **TypeScript `~6.0`** until `typescript-eslint` supports 7. Type-aware linting matters more
  to us than faster compiles.
- Node `>=22.12` supported, Node 24 in CI and in `.nvmrc`.
- pnpm version pinned through `packageManager`, so Corepack and CI use the same one.

## Consequences

- Moving to TypeScript 7 is a separate, deliberate change once the lint tooling catches up.
