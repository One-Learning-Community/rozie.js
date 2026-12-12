/**
 * Fix round 1 (F13) — `<input :indeterminate="expr">` on React.
 *
 * React has no `indeterminate` prop: `indeterminate={x}` set nothing, so the checkbox never showed
 * the mixed state. The binding goes through the element's ref instead
 * (`rozieIndeterminate(expr, forward)` from @rozie/runtime-react), which sets the DOM property
 * after every render, forwarding the element's own ref (author `ref`, bound `:ref`, or the
 * native-listener ref).
 */
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitReact } from '../emitReact.js';

function compile(src: string): string {
  const { ast } = parse(src, { filename: 'Test.rozie' });
  if (!ast) throw new Error('parse() returned null');
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  if (!ir) throw new Error('lowerToIR() returned null');
  return emitReact(ir, { filename: 'Test.rozie', source: src }).code;
}

const wrap = (body: string, script = '') => `<rozie name="IndProbe">
<props>{ on: { type: Boolean, default: false } }</props>
${script}
<template>
<div>${body}</div>
</template>
</rozie>`;

describe('React :indeterminate on an <input>', () => {
  it('sets the property through a ref, and passes no indeterminate prop', () => {
    const code = compile(wrap('<input type="checkbox" :indeterminate="$props.on" />'));
    expect(code).toMatch(/ref=\{rozieIndeterminate\(props\.on\)\}/);
    expect(code).not.toMatch(/indeterminate=\{/);
    expect(code).toMatch(/import \{[^}]*rozieIndeterminate[^}]*\} from '@rozie\/runtime-react'/);
  });

  it("forwards the author's ref", () => {
    const code = compile(
      wrap(
        '<input ref="box" type="checkbox" :indeterminate="$props.on" />',
        `<script>
$onMount(() => { $refs.box?.focus() })
</script>`,
      ),
    );
    expect(code).toMatch(/ref=\{rozieIndeterminate\(props\.on, box\)\}/);
    expect(code).not.toMatch(/ref=\{box\}/);
  });

  it('wraps the native-listener ref when the input has one', () => {
    const code = compile(
      wrap(
        `<input type="checkbox" :indeterminate="$props.on" @change.once="onChange" />`,
        `<script>
const onChange = () => {}
</script>`,
      ),
    );
    expect(code).toMatch(/ref=\{rozieIndeterminate\(props\.on, rozieNativeListeners</);
    expect((code.match(/ ref=\{/g) || []).length).toBe(1);
  });

  it('leaves a custom element alone', () => {
    const code = compile(wrap('<my-box :indeterminate="$props.on"></my-box>'));
    expect(code).not.toContain('rozieIndeterminate');
  });
});
