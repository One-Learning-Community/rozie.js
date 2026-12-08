/**
 * roz162-corpus.test.ts — quick 261207-aqa (owner decision "document + warn").
 *
 * ROZ162 warns when a plain top-level `let` that the template reads is written from inside a
 * function: a plain script variable is not reactive on any target, so the view does not update.
 * This pins the audit of the whole repo: NO shipped component source, demo or example trips it,
 * except the eight byte-identity ORACLE hosts below, which keep a plain `let` reassigned in
 * `$onMount` and echoed in the template ON PURPOSE (they only compare emitted text across the
 * inline and partial-inlined paths; nobody asserts the rendered value updates, and converting them
 * to `$data` would change the shape they exist to test).
 *
 * The audit's other 17 candidates (engine handles read by windowing helpers, slot-prop function
 * references, render-path guards) are excluded by the validator's conservative rules, not by
 * suppression: a function referenced only as a value is not a render dependency, a helper that
 * also reads reactive state is not followed, and a write made by a helper the template itself
 * calls needs no re-render.
 *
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

/** The oracle hosts: intentional plain-let echo (see the header). */
const ORACLE_HOSTS = new Set([
  'examples/InlineEquivHostH.rozie',
  'examples/InlineEquivHostJ.rozie',
  'examples/InlineEquivHostM.rozie',
  'examples/InlineEquivHostMulti.rozie',
  'examples/PartialInlineHostH.rozie',
  'examples/PartialInlineHostJ.rozie',
  'examples/PartialInlineHostM.rozie',
  'examples/PartialInlineHostMulti.rozie',
]);

function trackedRozieFiles(): string[] {
  return execFileSync('git', ['ls-files', 'packages/ui/*/src/*.rozie', 'examples/*.rozie', 'examples/demos/*.rozie'], {
    cwd: ROOT,
    encoding: 'utf8',
  })
    .split('\n')
    .filter((l) => l.length > 0);
}

describe('ROZ162 corpus audit — a plain `let` the template reads, written from a nested function', () => {
  const files = trackedRozieFiles();
  const hitsByFile = new Map<string, string[]>();
  for (const f of files) {
    const src = readFileSync(join(ROOT, f), 'utf8');
    const { diagnostics } = compile(src, { target: 'react', filename: f, sourceMap: false });
    const hits = diagnostics.filter((d) => d.code === RozieErrorCode.PLAIN_LET_NOT_REACTIVE).map((d) => d.message);
    if (hits.length > 0) hitsByFile.set(f, hits);
  }

  it('scans the shipped corpus (not an empty glob)', () => {
    expect(files.length).toBeGreaterThan(200);
  });

  it('no shipped component, demo or example trips it, except the eight oracle hosts', () => {
    const unexpected = [...hitsByFile.keys()].filter((f) => !ORACLE_HOSTS.has(f));
    expect(unexpected, unexpected.map((f) => `${f}: ${hitsByFile.get(f)![0]}`).join('\n')).toEqual([]);
  });

  it('the oracle hosts still trip it exactly once each (the rule works on its own corpus)', () => {
    for (const f of ORACLE_HOSTS) expect(hitsByFile.get(f)?.length, f).toBe(1);
  });
});
