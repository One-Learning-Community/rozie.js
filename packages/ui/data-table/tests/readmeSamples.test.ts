/**
 * readmeSamples.test.ts — the usage samples and the family README say what the source does
 * (data-table 0.10.x patch: E-02/P-3, P-2, P-22/E-13/E-14).
 *
 * The samples in `scripts/readme.mjs` (USAGE) are rendered into every leaf README and into
 * docs/components/data-table-usage.md. A sample is copied as written, so:
 *   - every attribute a Lit sample writes on <rozie-data-table> / <rozie-column> must be one the
 *     element observes (the CEM sidecar lists them; it is itself checked against the emitted
 *     `attribute:` literals by sidecars.test.ts). A `.prop` / `@event` / `?bool` binding must name a
 *     declared member / event / attribute.
 *   - no sample passes `getSubRows` together with a `#detail` renderer: with `getSubRows` set the
 *     detail panel never renders.
 * The family README's "surface at a glance" counts are compared with a fresh parse of the source.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDefaultRegistry, lowerToIR, parse, ProducerResolver } from '@rozie/core';
// @ts-expect-error — plain .mjs generator module, no types.
import { USAGE } from '../scripts/readme.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');

type Sample = { title: string; lang: string; code: string };
const usage = USAGE as Record<string, Sample[]>;

// ── Lit attributes ─────────────────────────────────────────────────────────────

type CemDecl = {
  tagName: string;
  attributes: Array<{ name: string; fieldName: string }>;
  members: Array<{ kind: string; name: string }>;
  events: Array<{ name: string }>;
};
const cem = JSON.parse(readFileSync(resolve(ROOT, 'packages', 'lit', 'custom-elements.json'), 'utf8'));
const decls: CemDecl[] = cem.modules[0].declarations;
const declFor = (tag: string) => decls.find((d) => d.tagName === tag)!;
/** Every `@property` field the emitted Lit element declares (props AND scoped-slot render props). */
const litProperties = (file: string) =>
  new Set(
    [...readFileSync(resolve(ROOT, 'packages', 'lit', 'src', file), 'utf8').matchAll(/@property\([^\n]*?\)\s+(\w+)[?!]?:/g)].map((m) => m[1]),
  );
const LIT_PROPERTIES: Record<string, Set<string>> = {
  'rozie-data-table': litProperties('DataTable.ts'),
  'rozie-column': litProperties('Column.ts'),
};

/**
 * The opening tags of `tag` in a sample, each as its raw attribute text. Skips over `${ … }`
 * (which can hold nested templates, arrows and `>`), and over quoted attribute values.
 */
function openingTags(code: string, tag: string): string[] {
  const out: string[] = [];
  let from = 0;
  for (;;) {
    const start = code.indexOf(`<${tag}`, from);
    if (start < 0) return out;
    const after = code[start + tag.length + 1];
    if (after !== undefined && !/[\s>]/.test(after)) { from = start + 1; continue; }
    let i = start + tag.length + 1;
    let depth = 0;
    let quote: string | null = null;
    for (; i < code.length; i++) {
      const ch = code[i];
      if (quote) { if (ch === quote) quote = null; continue; }
      if (depth === 0 && (ch === '"' || ch === "'")) { quote = ch; continue; }
      if (ch === '$' && code[i + 1] === '{') { depth++; i++; continue; }
      if (depth > 0 && ch === '{') { depth++; continue; }
      if (depth > 0 && ch === '}') { depth--; continue; }
      if (depth === 0 && ch === '>') break;
    }
    out.push(code.slice(start + tag.length + 1, i));
    from = i;
  }
}

/** Attribute names at the top level of an opening tag's text (values and `${}` skipped). */
function attributeNames(attrText: string): string[] {
  const names: string[] = [];
  let i = 0;
  while (i < attrText.length) {
    const m = /^[\s]*([^\s=>]+)/.exec(attrText.slice(i));
    if (!m) break;
    names.push(m[1]);
    i += m[0].length;
    if (attrText[i] !== '=') continue;
    i++;
    if (attrText[i] === '"' || attrText[i] === "'") {
      const q = attrText[i];
      i = attrText.indexOf(q, i + 1) + 1;
    } else if (attrText.startsWith('${', i)) {
      let depth = 0;
      for (; i < attrText.length; i++) {
        if (attrText[i] === '{') depth++;
        else if (attrText[i] === '}') { depth--; if (depth === 0) { i++; break; } }
      }
    } else {
      while (i < attrText.length && !/\s/.test(attrText[i])) i++;
    }
  }
  return names;
}

function badLitAttributes(code: string): string[] {
  const bad: string[] = [];
  // A sample may show a tag inside a `//` comment; check it like code.
  code = code.replace(/^(\s*)\/\/ ?/gm, "$1");
  for (const tag of ["rozie-data-table", "rozie-column"]) {
    const decl = declFor(tag);
    const attrs = new Set(decl.attributes.map((a) => a.name));
    const fields = new Set([...decl.members.map((m) => m.name), ...LIT_PROPERTIES[tag]]);
    const events = new Set(decl.events.map((e) => e.name));
    for (const text of openingTags(code, tag)) {
      for (const name of attributeNames(text)) {
        if (name.startsWith('.')) { if (!fields.has(name.slice(1))) bad.push(`${tag} ${name}`); continue; }
        if (name.startsWith('@')) { if (!events.has(name.slice(1))) bad.push(`${tag} ${name}`); continue; }
        const attr = name.startsWith('?') ? name.slice(1) : name;
        if (attr === 'style' || attr === 'class' || attr === 'slot') continue;
        if (!attrs.has(attr)) bad.push(`${tag} ${name}`);
      }
    }
  }
  return bad;
}

describe('Lit usage samples write only attributes the elements observe', () => {
  it('the CEM lists attributes and members for both elements', () => {
    expect(declFor('rozie-data-table').attributes.length).toBeGreaterThan(20);
    expect(declFor('rozie-column').attributes.length).toBeGreaterThan(10);
  });

  it('the attribute scanner sees through `${}` values', () => {
    const code = '<rozie-data-table .data=${rows} selectionmode="multiple" .cell=${({ v }) => v > 1 ? html`<b>${v}</b>` : v} stickyheader></rozie-data-table>';
    expect(attributeNames(openingTags(code, 'rozie-data-table')[0])).toEqual(['.data', 'selectionmode', '.cell', 'stickyheader']);
  });

  it.each(usage.lit.map((s) => [s.title, s] as const))('%s', (_title, sample) => {
    expect(badLitAttributes(sample.code)).toEqual([]);
  });
});

// ── getSubRows + #detail ──────────────────────────────────────────────────────

const DETAIL_RENDERER: Record<string, RegExp> = {
  react: /\brenderDetail\b/,
  vue: /#detail\b|v-slot:detail\b/,
  svelte: /\{#snippet detail\b/,
  angular: /#detail\b/,
  solid: /\bdetailSlot\b/,
  lit: /\.detail=/,
};

describe('no usage sample passes getSubRows together with a #detail renderer', () => {
  const cases = Object.entries(usage).flatMap(([target, sets]) => sets.map((s) => [target, s.title, s] as const));
  it.each(cases)('%s: %s', (target, _title, sample) => {
    const both = /\bgetSubRows\b/.test(sample.code) && DETAIL_RENDERER[target].test(sample.code);
    expect(both).toBe(false);
  });
});

// ── Family README counts ──────────────────────────────────────────────────────

type IR = {
  props: Array<{ name: string; isModel?: boolean }>;
  emits: string[];
  expose: Array<{ name: string }>;
  slots: Array<{ name: string; namePrefix?: string; params?: unknown[] }>;
};
const filename = resolve(ROOT, 'src', 'DataTable.rozie');
const { ast } = parse(readFileSync(filename, 'utf8'), { filename });
const ir = lowerToIR(ast, {
  modifierRegistry: createDefaultRegistry(),
  filename,
  resolver: new ProducerResolver({ root: ROOT }),
}).ir as unknown as IR;

const readme = readFileSync(resolve(ROOT, 'README.md'), 'utf8');
const num = (re: RegExp) => {
  const m = re.exec(readme);
  return m ? Number(m[1]) : NaN;
};

describe('the family README counts match the source', () => {
  it('props', () => {
    expect(num(/\*\*(\d+) props\*\*/)).toBe(ir.props.length);
  });
  it('model slices', () => {
    expect(num(/including (\d+) independent \*\*two-way/)).toBe(ir.props.filter((p) => p.isModel).length);
  });
  it('events', () => {
    expect(num(/\*\*(\d+) events\*\*/)).toBe(ir.emits.length);
  });
  it('handle methods', () => {
    expect(num(/A (\d+)-method imperative handle/)).toBe(ir.expose.length);
  });
  it('scoped slots', () => {
    const named = new Set(ir.slots.filter((s) => s.name && !s.namePrefix && s.params?.length).map((s) => s.name));
    expect(num(/\*\*(\d+) scoped slots\*\*/)).toBe(named.size);
  });
  it('slot families', () => {
    const families = new Set(ir.slots.filter((s) => s.namePrefix).map((s) => s.namePrefix));
    expect(num(/(\d+) per-column slot families/)).toBe(families.size);
  });
  it('theme tokens', () => {
    const css = readFileSync(resolve(ROOT, 'src', 'themes', 'base.css'), 'utf8');
    const tokens = new Set(css.match(/--rozie-data-table-[a-z0-9-]+/g));
    expect(num(/themed through (\d+) `--rozie-data-table-\*`/)).toBe(tokens.size);
    for (const page of ['data-table.md', 'data-table-comparison.md']) {
      const text = readFileSync(resolve(ROOT, '..', '..', '..', 'docs', 'components', page), 'utf8');
      // Both phrasings: "themed through N `--rozie-data-table-*` …" and "N CSS-var tokens" (the
      // comparison table) — C7: the table said 19 while the prose said 20.
      const counts = [
        ...text.matchAll(/themed through (\d+) `--rozie-data-table-\*`/g),
        ...text.matchAll(/(\d+) CSS-var tokens/g),
      ].map((m) => Number(m[1]));
      expect(counts.length, page).toBeGreaterThan(0);
      expect(counts, page).toEqual(counts.map(() => tokens.size));
    }
 
    // Closing patch, item 7: the six generated leaf READMEs (the intro said 18 while the theming
    // section said 20).
    for (const t of ['vue', 'react', 'svelte', 'angular', 'solid', 'lit']) {
      const text = readFileSync(resolve(ROOT, 'packages', t, 'README.md'), 'utf8');
      const counts = [...text.matchAll(/themed through (\d+) `--rozie-data-table-\*`/g)].map((m) => Number(m[1]));
      expect(counts.length, t).toBeGreaterThan(1);
      expect(counts, t).toEqual(counts.map(() => tokens.size));
    }
  });
});
