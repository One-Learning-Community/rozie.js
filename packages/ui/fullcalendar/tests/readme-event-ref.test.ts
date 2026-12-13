/**
 * README Events section documents the event ref (261212-v8e): every ref field, derived
 * from the source `<types>` interface (never hard-coded), the `getApi()?.getEventById()`
 * lookup for the live event, and, on the Vue README only, the wrapper-must-declare-emits
 * note (standard Vue attribute fallthrough, not a Rozie bug).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
// @ts-expect-error — untyped .mjs codegen helper
import { renderReadme } from '../scripts/readme.mjs';
// @ts-expect-error — untyped .mjs codegen helper
import { handleManifest } from '../scripts/handle-manifest.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, '../src/FullCalendar.rozie');
const source = readFileSync(SRC, 'utf8');

const { ast } = parse(source, { filename: 'FullCalendar.rozie' });
const { ir } = lowerToIR(ast!, { modifierRegistry: createDefaultRegistry(), filename: SRC });

// The expected key list is read from the source text, so the README cannot drift from the type.
const body = source.match(/export interface FullCalendarEventRef\s*\{([^}]*)\}/)?.[1] ?? '';
const KEYS = body
  .split(';')
  .map((s) => s.trim().split(':')[0]!.trim())
  .filter(Boolean);
const REF_LITERAL = `{ ${KEYS.join(', ')} }`;

const eventsSection = (target: string): string => {
  const md: string = renderReadme(target, ir, `@rozie-ui/fullcalendar-${target}`, handleManifest);
  const start = md.indexOf('## Events');
  const rest = md.slice(start + '## Events'.length);
  const next = rest.search(/\n## /);
  return next === -1 ? rest : rest.slice(0, next);
};

const ALL = ['react', 'vue', 'svelte', 'angular', 'solid', 'lit'] as const;
const NON_VUE = ['react', 'svelte', 'angular', 'solid', 'lit'] as const;
const VUE_PHRASE = 'standard Vue attribute fallthrough';

describe('README Events section documents the event ref (261212-v8e)', () => {
  it.each(ALL)('%s README lists the ref keys and the getEventById lookup', (target) => {
    const section = eventsSection(target);
    expect(section).toContain(REF_LITERAL);
    expect(section).toContain('getEventById(');
    expect(section).toContain('`url`');
    expect(section).toContain('`extendedProps`');
  });

  it('vue README explains that a wrapper re-emitting these events must declare emits', () => {
    const section = eventsSection('vue');
    expect(section).toContain(VUE_PHRASE);
    expect(section).toContain('`emits`');
  });

  it.each(NON_VUE)('%s README has no Vue wrapper note', (target) => {
    expect(eventsSection(target)).not.toContain(VUE_PHRASE);
  });
});
