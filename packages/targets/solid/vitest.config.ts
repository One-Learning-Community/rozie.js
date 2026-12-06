// Vitest config for @rozie/target-solid.
// happy-dom env for DOM-dependent tests.
//
// Per RESEARCH.md §"Pitfall 8": anchor `test.root` to __dirname so snapshot
// path resolution is stable across `pnpm --filter @rozie/target-solid test`
// from repo root vs direct invocation in the package directory.
import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  // `portal-context.test.ts` MOUNTS compiled components, which needs solid-js's browser build
  // (the `node` condition resolves the SSR stubs where `createEffect` / `onMount` are no-ops).
  // Same fix as packages/runtime/solid/vitest.config.ts. The other tests here only inspect
  // emitted text, so they are unaffected.
  resolve: {
    conditions: ['browser'],
  },
  test: {
    server: { deps: { inline: [/solid-js/] } },
    environment: 'happy-dom',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    root: __dirname,
    snapshotFormat: { printBasicPrototype: false },
    // Turbo-parallel runs contend for CPU during heavy core-src imports
    // (parse/lowerToIR in emitTypes.test.ts); 5s default flakes under load.
    // Mirrors the repo-wide fix in ef7e11b6 / 6c0644fd.
    testTimeout: 30000,
  },
});
