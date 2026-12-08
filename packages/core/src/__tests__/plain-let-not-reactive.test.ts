/**
 * ROZ162 — a plain top-level `let` the template reads, written from a nested function.
 *
 * A plain script variable is not reactive on ANY target: writing it never re-renders the view
 * (React keeps it in a ref; Vue, Svelte, Solid, Lit and Angular in a plain variable or field).
 * Angular under zone.js looked like it worked, because any in-zone task triggered a change
 * detection pass; the zone boundary (quick 261207-aqa) ended that accident. The warning steers the
 * author to `<data>` / `$data.x`. It is deliberately conservative: it fires only when ALL of
 *   - the variable is a top-level `let`,
 *   - the template READS it in a render position (interpolation, binding, r-if / r-show / r-text /
 *     r-html, an r-for iterable, an `{{ }}` inside a static attribute), directly or through a
 *     top-level helper function (transitively),
 *   - and it is WRITTEN from inside a function (a lifecycle hook, `$watch`, `<listeners>` handler,
 *     a helper, any nested closure). A write that happens only in synchronous top-level setup, or a
 *     variable the template never reads, stays silent.
 */
import { describe, expect, it } from 'vitest';
import { compile } from '../compile.js';

const CODE = 'ROZ162';

function hits(src: string, target: 'react' | 'vue' | 'svelte' | 'solid' | 'lit' | 'angular' = 'angular') {
  const r = compile(src, { target, filename: 'Probe.rozie', sourceMap: false });
  return r.diagnostics.filter((d) => d.code === CODE);
}

const wrap = (script: string, template: string, extra = ''): string => `<rozie name="Probe">
${extra}
<script lang="ts">
${script}
</script>
<template>
${template}
</template>
</rozie>`;

describe('ROZ162 — plain let the template reads, written from a nested function', () => {
  describe('fires', () => {
    it('a write in an $onMount timer, read by an interpolation', () => {
      const d = hits(
        wrap(
          `let msg = 'a'
$onMount(() => {
  const id = setTimeout(() => { msg = 'b' }, 5)
  return () => clearTimeout(id)
})`,
          `<div>{{ msg }}</div>`,
        ),
      );
      expect(d).toHaveLength(1);
      expect(d[0]!.severity).toBe('warning');
      expect(d[0]!.message).toContain("'msg'");
      expect(d[0]!.message).toContain('<data>');
      expect(d[0]!.message).toContain('$onMount');
    });

    it('a write in a $watch callback', () => {
      expect(
        hits(
          wrap(
            `let seen = 0
$watch(() => $props.n, (v) => { seen = v })`,
            `<span>{{ seen }}</span>`,
            `<props>{ n: { type: Number, default: 0 } }</props>`,
          ),
        ),
      ).toHaveLength(1);
    });

    it('a write in a <listeners> handler', () => {
      const d = hits(
        wrap(
          `let key = ''`,
          `<span>{{ key }}</span>`,
          `<listeners>
  <listener :target="document" @keydown="(e) => { key = e.key }" />
</listeners>`,
        ),
      );
      expect(d).toHaveLength(1);
      expect(d[0]!.message).toContain('<listeners>');
    });

    it('a write in a helper function, read through another helper (transitive)', () => {
      expect(
        hits(
          wrap(
            `let count = 0
const readCount = (): number => count
const label = (): string => 'n=' + readCount()
const bump = (): void => { count = count + 1 }`,
            `<button @click="bump()">{{ label() }}</button>`,
          ),
        ),
      ).toHaveLength(1);
    });

    it('a render-path write elsewhere does not hide a write from outside the render path', () => {
      expect(
        hits(
          wrap(
            `let seen = 0
const show = (): number => { seen = seen + 1; return seen }
$onMount(() => { setTimeout(() => { seen = 99 }, 5) })`,
            `<i>{{ show() }}</i>`,
          ),
        ),
      ).toHaveLength(1);
    });

    it('an update expression counts as a write', () => {
      expect(
        hits(wrap(`let n = 0\nconst tick = (): void => { n++ }`, `<b>{{ n }}</b>`)),
      ).toHaveLength(1);
    });

    it('reads in a binding, r-if, an r-for iterable and a static attribute interpolation', () => {
      for (const template of [
        `<p :title="t">x</p>`,
        `<p r-if="t">x</p>`,
        `<ul><li r-for="i in t" :key="i">{{ i }}</li></ul>`,
        `<p class="a {{ t }}">x</p>`,
      ]) {
        expect(hits(wrap(`let t: any = []\nconst set = (): void => { t = [1] }`, template)), template).toHaveLength(1);
      }
    });

    it('is reported once per variable, with the same diagnostic on all six targets', () => {
      const src = wrap(
        `let msg = 'a'
$onMount(() => { setTimeout(() => { msg = 'b'; msg = 'c' }, 5) })`,
        `<div>{{ msg }} {{ msg }}</div>`,
      );
      const messages = (['react', 'vue', 'svelte', 'solid', 'lit', 'angular'] as const).map((t) =>
        hits(src, t).map((d) => d.message),
      );
      for (const m of messages) expect(m).toHaveLength(1);
      expect(new Set(messages.map((m) => m[0])).size).toBe(1);
    });
  });

  describe('stays silent', () => {
    it('a variable the template never reads (an engine handle)', () => {
      expect(
        hits(wrap(`let engine: any = null\n$onMount(() => { engine = {} })`, `<div>static</div>`)),
      ).toHaveLength(0);
    });

    it('a write that only happens in synchronous top-level setup', () => {
      expect(
        hits(wrap(`let ctx: any = null\nctx = { id: 1 }\nconst readIt = (): any => ctx`, `<div>{{ readIt() }}</div>`)),
      ).toHaveLength(0);
    });

    it('a variable read only in an event handler (not a render position)', () => {
      expect(
        hits(
          wrap(
            `let last = ''\nconst use = (s: string): void => { console.log(s) }\n$onMount(() => { last = 'x' })`,
            `<button @click="use(last)">go</button>`,
          ),
        ),
      ).toHaveLength(0);
    });

    it('a name shadowed in the template by an r-for alias or a slot param', () => {
      expect(
        hits(
          wrap(
            `let row = 0\n$onMount(() => { row = 1 })`,
            `<ul><li r-for="row in items" :key="row">{{ row }}</li></ul>`,
            `<data>{ items: [] }</data>`,
          ),
        ),
      ).toHaveLength(0);
    });

    it('a helper the template calls that does not touch the variable', () => {
      expect(
        hits(
          wrap(
            `let hidden = 0\nconst title = (): string => 'T'\n$onMount(() => { hidden = 1 })`,
            `<h1>{{ title() }}</h1>`,
          ),
        ),
      ).toHaveLength(0);
    });

    it('reactive state: $data is the right declaration', () => {
      expect(
        hits(
          wrap(`$onMount(() => { setTimeout(() => { $data.msg = 'b' }, 5) })`, `<div>{{ $data.msg }}</div>`, `<data>{ msg: 'a' }</data>`),
        ),
      ).toHaveLength(0);
    });

    it('a guard / memo the render path itself maintains (written only by a helper the template calls)', () => {
      expect(
        hits(
          wrap(
            `let last = -1
const tip = (pos: number): string => {
  if (pos === last) return ''
  last = pos
  return 'p' + pos
}`,
            `<span :data-pos="tip(3)">x</span>`,
          ),
        ),
      ).toHaveLength(0);
    });

    it('a function passed as a value (a slot prop / handler), never called while rendering', () => {
      expect(
        hits(
          wrap(
            `let timers: any = {}
const clear = (): void => { timers = {} }
$onMount(() => { timers = { a: 1 } })`,
            `<slot name="item" :clear="clear"></slot>`,
          ),
        ),
      ).toHaveLength(0);
    });

    it('a helper that also reads reactive state (the plain let is a handle it consults)', () => {
      expect(
        hits(
          wrap(
            `let virtualizer: any = null
const padTop = (): number => $data.ver * 0 + (virtualizer ? virtualizer.offset : 0)
$onMount(() => { virtualizer = { offset: 4 } })`,
            `<div :style="'padding-top:' + padTop() + 'px'">x</div>`,
            `<data>{ ver: 0 }</data>`,
          ),
        ),
      ).toHaveLength(0);
    });

    it('a let that is never reassigned, and a variable read only in <script>', () => {
      expect(hits(wrap(`let fixed = 'a'`, `<div>{{ fixed }}</div>`))).toHaveLength(0);
      expect(
        hits(wrap(`let hidden = 0\nconst f = (): number => hidden\n$onMount(() => { hidden = f() + 1 })`, `<div>static</div>`)),
      ).toHaveLength(0);
    });
  });
});
