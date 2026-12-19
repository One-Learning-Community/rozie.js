/**
 * RUNTIME-CJS-INTEROP — the CommonJS builds of the @rozie runtimes work under plain `require`
 * (quick task 261218-9ox, found by the dual-entry probe).
 *
 * The finding. `@rozie/runtime-react`'s `src/clsx.ts` was `export { default as clsx } from 'clsx'`.
 * rolldown compiled that for CommonJS as `let clsx = require("clsx")` plus a getter returning
 * `clsx.default`, with no `__toESM` interop. clsx's CommonJS build is `module.exports = clsx`
 * (a function with a named `.clsx` property) and has NO `.default`, so under plain Node
 * `require('@rozie/runtime-react').clsx` was `undefined` and every emitted component that
 * composes classes threw on render. ESM was unaffected (clsx's ESM build has a default
 * export). It stayed invisible because a React leaf's CSS `require("./X.css")` crashed first.
 *
 * Why this class of bug exists. A default re-export of a CommonJS package reads `.default` off
 * the `require()` result. That only works when the bundler routes the binding through
 * `__toESM(...)`, which synthesizes `.default`. Re-exporting the package's NAMED export
 * (`clsx`, present in both builds) sidesteps the interop entirely.
 *
 * What is scanned. runtime-react, runtime-solid, runtime-lit, runtime-vue and
 * runtime-keynav-core, all built with tsdown to a dist/index.cjs (turbo builds them before
 * this package's tests: they are devDependencies). runtime-svelte ships source and
 * runtime-angular ships FESM only, so neither has a CommonJS build to scan.
 * The scan: for every `let|var|const NAME = require("SPEC");` binding that is not followed
 * anywhere by `NAME = __toESM(NAME`, the file must not read `NAME.default`.
 */
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const RUNTIME_DIR = resolve(HERE, '../../packages/runtime');
const RUNTIMES = ['react', 'solid', 'lit', 'vue', 'keynav-core'];

describe('RUNTIME-CJS-INTEROP — runtime CommonJS builds', () => {
  it('runtime-react CJS: clsx works under plain require', () => {
    const r = spawnSync(
      process.execPath,
      ['-e', "process.stdout.write(String(require('@rozie/runtime-react').clsx('a', false, { b: true })))"],
      { cwd: HERE, encoding: 'utf8', timeout: 60000 },
    );
    expect(r.status, `require failed:\n${r.stderr}`).toBe(0);
    expect(r.stdout).toBe('a b');
  });

  it('no runtime CJS build reads .default from a require() binding that skipped __toESM', () => {
    const failures: string[] = [];
    for (const runtime of RUNTIMES) {
      const file = join(RUNTIME_DIR, runtime, 'dist/index.cjs');
      if (!existsSync(file)) {
        failures.push(`runtime-${runtime}: ${file} is missing (build it first)`);
        continue;
      }
      const text = readFileSync(file, 'utf8');
      for (const m of text.matchAll(/^\s*(?:let|var|const)\s+([A-Za-z_$][\w$]*)\s*=\s*require\("([^"]+)"\);/gm)) {
        const name = m[1]!;
        if (text.includes(`${name} = __toESM(${name}`)) continue;
        if (new RegExp(`\\b${name.replace(/\$/g, '\\$')}\\.default\\b`).test(text)) {
          failures.push(`runtime-${runtime}: ${name} (require("${m[2]}")) is read as ${name}.default without __toESM`);
        }
      }
    }
    expect(failures, failures.join('\n')).toEqual([]);
  });
});
