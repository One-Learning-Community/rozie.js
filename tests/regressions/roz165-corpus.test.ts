/**
 * roz165-corpus.test.ts — quick 261213-8pe.
 *
 * ROZ165 (STATE_SETTER_NAME_COLLISION) is a hard error when a `<data>` key, model prop,
 * `$computed` or ref is named like the setter React and Solid generate for another `<data>` key
 * or model prop (`set` + capitalized name: `log` + `setLog`). Such a component is declared
 * twice in the React and Solid output. This pins that NO tracked `.rozie` file in the repo trips
 * it, so the new error cannot break an existing component, demo, example or fixture.
 *
 * The rule is target-independent (it runs in `lowerToIR`), so one target is enough.
 * `tests/regressions` resolves `@rozie/core` through its built `dist`, so this reflects the
 * validator only after `pnpm --filter @rozie/core build`.
 */
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile, RozieErrorCode } from '@rozie/core';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function trackedRozieFiles(): string[] {
  return execFileSync('git', ['ls-files', '*.rozie'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter((l) => l.length > 0);
}

describe('ROZ165 corpus audit — a binding named like another binding\'s React/Solid setter', () => {
  const files = trackedRozieFiles();
  const hitsByFile = new Map<string, string[]>();
  for (const f of files) {
    const src = readFileSync(join(ROOT, f), 'utf8');
    const { diagnostics } = compile(src, { target: 'react', filename: f, sourceMap: false });
    const hits = diagnostics
      .filter((d) => d.code === RozieErrorCode.STATE_SETTER_NAME_COLLISION)
      .map((d) => d.message);
    if (hits.length > 0) hitsByFile.set(f, hits);
  }

  it('scans the corpus (not an empty glob)', () => {
    expect(files.length).toBeGreaterThan(600);
  });

  it('no tracked .rozie trips ROZ165', () => {
    const hit = [...hitsByFile.keys()];
    expect(hit, hit.map((f) => `${f}: ${hitsByFile.get(f)![0]}`).join('\n')).toEqual([]);
  });
});
