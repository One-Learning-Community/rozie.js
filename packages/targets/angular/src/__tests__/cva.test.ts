// cva.test.ts — Phase 23 Plan 03 (angular-cva-forms-integration).
//
// Asserts the DYNAMIC CVA behavior wired by Plan 03:
//   - Task 1: __rozieCvaOnChange injection at every internal model-write site
//             (script / template / listener), expression-context-safe via a
//             SequenceExpression, NEVER via effect().
//   - Task 2: the disabled OR-merge `(this.disabled() || this.__rozieCvaDisabled())`
//             at every internal `disabled` read on a CVA component declaring a
//             `disabled` prop only.
//   - Task 3: ROZ124 (collision error) / ROZ125 (multi-model info) /
//             ROZ126 (no-disabled info) emitted from cvaDiagnostics.ts; compile()
//             never throws.
//
// The static CVA class shape (methods/members/decorator) is Plan 02 — covered
// by cva-emit.test.ts.

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Diagnostic, IRComponent } from '@rozie/core';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { type EmitAngularOptions, emitAngular } from '../emitAngular.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CVA_FIXTURES = resolve(__dirname, 'cva-fixtures');

function loadIR(src: string, filename: string): IRComponent {
  const result = parse(src, { filename });
  if (!result.ast) {
    throw new Error(
      `parse() returned null AST for ${filename}: ${result.diagnostics.map((d) => d.code).join(', ')}`,
    );
  }
  const lowered = lowerToIR(result.ast, {
    modifierRegistry: createDefaultRegistry(),
  });
  if (!lowered.ir) {
    throw new Error(`lowerToIR() returned null IR for ${filename}`);
  }
  return lowered.ir;
}

function compileAngular(
  src: string,
  filename: string,
  opts: EmitAngularOptions = {},
): { code: string; diagnostics: Diagnostic[] } {
  const ir = loadIR(src, filename);
  const { code, diagnostics } = emitAngular(ir, { filename, source: src, ...opts });
  return { code, diagnostics };
}

function fixture(name: string): string {
  return readFileSync(resolve(CVA_FIXTURES, `${name}.rozie`), 'utf8');
}

// ---------------------------------------------------------------------------
// Task 1 — __rozieCvaOnChange injection at model-write sites.
// ---------------------------------------------------------------------------

// A single-model component whose <script> writes the model prop via a setter
// (statement-context write), plus a template handler write and a ternary
// expression-context write to exercise the SequenceExpression path.
const WRITE_SRC = `<rozie name="WriteProbe">
<props>{ value: { type: String, default: '', model: true } }</props>
<script>
function setValue(v) {
  $model.value = v
}
function setViaTernary(v, ok) {
  ok ? ($model.value = v) : null
}
</script>
<template>
  <input class="w" :value="$props.value" @input="$model.value = 'x'" />
</template>
</rozie>`;
const WRITE_FILE = 'WriteProbe.rozie';

describe('emitAngular CVA — Task 1: __rozieCvaOnChange at write sites', () => {
  const { code } = compileAngular(WRITE_SRC, WRITE_FILE);

  // quick 261207-aqa — the callback receives the value the model holds AFTER the write, read
  // back (`this.value()`), so the right-hand side is evaluated exactly once. It used to re-emit a
  // clone of the rhs after the setter (a model-reading rhs was applied twice).
  it('injects __rozieCvaOnChange adjacent to the statement-context script setter, reading the value back', () => {
    expect(code).toContain('this.value.set(v)');
    expect(code).toContain('this.__rozieCvaOnChange(this.value())');
    expect(code).not.toContain('this.__rozieCvaOnChange(v)');
  });

  it('emits a SequenceExpression for an expression-context model write', () => {
    // ok ? ($model.value = v) : null
    //   → ok ? (this.value.set(v), this.__rozieCvaOnChange(this.value())) : null
    expect(code).toMatch(/\(this\.value\.set\(v\),\s*this\.__rozieCvaOnChange\(this\.value\(\)\)\)/);
  });

  it('a template handler write is ONE `__rozieCvaSet(...)` call (no comma form, no private member)', () => {
    // @input="$model.value = 'x'" → __rozieCvaSet('x'). Angular's template parser has no comma
    // operator and a template cannot reach a private member, so the write is a single call to a
    // protected helper that sets the model and reports the value read back.
    expect(code).toContain("(input)=\"__rozieCvaSet('x')\"");
    expect(code).not.toMatch(/value\.set\('x'\),\s*__rozieCvaOnChange/);
    expect(code).toMatch(/protected __rozieCvaSet\(v: string\): void \{\s*this\.value\.set\(v\);\s*this\.__rozieCvaOnChange\(this\.value\(\)\);\s*\}/);
    expect(code).toContain('protected __rozieCvaOnChange:');
  });

  it('a compound write evaluates the rhs once: the callback reads the model back', () => {
    const compound = compileAngular(
      `<rozie name="CompoundProbe">
<props>{ value: { type: Number, default: 0, model: true } }</props>
<script>
function more() { $model.value += 2 }
function bump() { $model.value++ }
</script>
<template><button @click="$model.value += 3">x</button></template>
</rozie>`,
      'CompoundProbe.rozie',
    ).code;
    expect(compound).toContain('this.value.set(this.value() + 2)');
    expect(compound).toContain('this.__rozieCvaOnChange(this.value())');
    expect(compound).not.toMatch(/__rozieCvaOnChange\(this\.value\(\) [+-]/);
    expect(compound).toContain('__rozieCvaSet(value() + 3)');
  });

  it('does NOT wire __rozieCvaOnChange via effect()', () => {
    // No effect( ... __rozieCvaOnChange ) construct anywhere.
    expect(code).not.toMatch(/effect\([^)]*__rozieCvaOnChange/);
  });
});

describe('emitAngular CVA — Task 1: non-CVA components are untouched', () => {
  it('a multi-model component never injects __rozieCvaOnChange', () => {
    const { code } = compileAngular(fixture('MultiModelProbe'), 'MultiModelProbe.rozie');
    expect(code).not.toContain('__rozieCvaOnChange');
  });

  it('a single-model component with cva:false never injects __rozieCvaOnChange', () => {
    const { code } = compileAngular(WRITE_SRC, WRITE_FILE, { cva: false });
    expect(code).not.toContain('__rozieCvaOnChange');
  });
});

// ---------------------------------------------------------------------------
// CR-01 (Phase 23 review) — the view→model bridge on the two-way binding emit
// path. The idiomatic single-form-control shape is a wrapped native <input> with
// `r-model="$model.value"` (or a consumer-side `r-model:value=`). These emit
// `(...Change)="value.set($event)"` directly in emitTemplateAttribute and
// previously BYPASSED the __rozieCvaOnChange notify entirely, so user input never
// reached the FormControl. The fix folds the notify into the change handler when
// the bound signal IS the single CVA model prop.
// ---------------------------------------------------------------------------

// Native form-input r-model on the single CVA model prop (the most natural CVA
// shape — a wrapped <input>). The lvalue is `$props.value` — the signal-target
// form resolveSignalNameForLValue recognizes for a model:true prop.
const RMODEL_NATIVE_SRC = `<rozie name="RModelNativeProbe">
<props>{ value: { type: String, default: '', model: true } }</props>
<template>
  <input class="rm" r-model="$props.value" />
</template>
</rozie>`;
const RMODEL_NATIVE_FILE = 'RModelNativeProbe.rozie';

// Consumer-side r-model:value= two-way binding onto a child component whose
// `value` is the single CVA model prop.
const RMODEL_CONSUMER_SRC = `<rozie name="RModelConsumerProbe">
<props>{ value: { type: String, default: '', model: true } }</props>
<template>
  <div r-model:value="$props.value"></div>
</template>
</rozie>`;
const RMODEL_CONSUMER_FILE = 'RModelConsumerProbe.rozie';

describe('emitAngular CVA — CR-01: view→model bridge on the two-way r-model path', () => {
  it('native r-model on the CVA prop notifies __rozieCvaOnChange in the change handler', () => {
    const { code } = compileAngular(RMODEL_NATIVE_SRC, RMODEL_NATIVE_FILE);
    // (ngModelChange)="value.set($event); __rozieCvaOnChange($event)"
    expect(code).toContain('value.set($event)');
    expect(code).toContain('__rozieCvaOnChange($event)');
    expect(code).toMatch(
      /\(ngModelChange\)="value\.set\(\$event\); __rozieCvaOnChange\(\$event\)"/,
    );
  });

  it('native r-model on the CVA prop emits NO notify under cva:false', () => {
    const { code } = compileAngular(RMODEL_NATIVE_SRC, RMODEL_NATIVE_FILE, {
      cva: false,
    });
    expect(code).toContain('value.set($event)');
    expect(code).not.toContain('__rozieCvaOnChange');
  });

  it('consumer-side r-model:value= on the CVA prop notifies __rozieCvaOnChange', () => {
    const { code } = compileAngular(RMODEL_CONSUMER_SRC, RMODEL_CONSUMER_FILE);
    // (valueChange)="value.set($event); __rozieCvaOnChange($event)"
    expect(code).toContain('value.set($event)');
    expect(code).toContain('__rozieCvaOnChange($event)');
    expect(code).toMatch(/\(valueChange\)="value\.set\(\$event\); __rozieCvaOnChange\(\$event\)"/);
  });

  it('consumer-side r-model:value= on the CVA prop emits NO notify under cva:false', () => {
    const { code } = compileAngular(RMODEL_CONSUMER_SRC, RMODEL_CONSUMER_FILE, {
      cva: false,
    });
    expect(code).toContain('value.set($event)');
    expect(code).not.toContain('__rozieCvaOnChange');
  });
});

// ---------------------------------------------------------------------------
// Task 2 — disabled OR-merge.
// ---------------------------------------------------------------------------

// A flatpickr-shaped single-model component WITH a `disabled` prop, read in the
// <script>, a template binding, and a listener.
const DISABLED_SRC = `<rozie name="DisabledProbe">
<props>
{
  value: { type: String, default: '', model: true },
  disabled: { type: Boolean, default: false },
}
</props>
<script>
function maybeWrite(v) {
  if ($props.disabled) return
  $model.value = v
}
</script>
<template>
  <input class="d" :disabled="$props.disabled" :value="$props.value" />
</template>
</rozie>`;
const DISABLED_FILE = 'DisabledProbe.rozie';

// Same shape but NO `disabled` prop — the merge must NOT appear.
const NO_DISABLED_SRC = fixture('SingleModelNoDisabled');
const NO_DISABLED_FILE = 'SingleModelNoDisabled.rozie';

describe('emitAngular CVA — Task 2: disabled OR-merge', () => {
  const { code } = compileAngular(DISABLED_SRC, DISABLED_FILE);

  it('OR-merges __rozieCvaDisabled into the script disabled read', () => {
    expect(code).toContain('this.disabled() || this.__rozieCvaDisabled()');
  });

  it('OR-merges __rozieCvaDisabled into the template disabled binding', () => {
    // Template context drops `this.` → (disabled() || this.__rozieCvaDisabled())
    expect(code).toMatch(/disabled\(\)\s*\|\|\s*this\.__rozieCvaDisabled\(\)/);
  });

  it('does NOT merge for a non-CVA component', () => {
    const { code: off } = compileAngular(DISABLED_SRC, DISABLED_FILE, {
      cva: false,
    });
    expect(off).not.toContain('__rozieCvaDisabled()');
  });

  it('does NOT merge a non-disabled prop read', () => {
    // value is a model prop, not the disabled prop — never OR-merged.
    expect(code).not.toMatch(/value\(\)\s*\|\|\s*this\.__rozieCvaDisabled/);
  });

  // WR-05 — a NON-Boolean `disabled` prop must NOT be OR-merged (the merge
  // would be truthy-broken: `'no' || false` is `'no'`, so setDisabledState(false)
  // could never re-enable the control). Instead the non-Boolean disabled leaves
  // setDisabledState a no-op and ROZ126 fires.
  it('does NOT OR-merge a non-Boolean (String) disabled prop, and fires ROZ126', () => {
    const STRING_DISABLED_SRC = `<rozie name="StringDisabledProbe">
<props>
{
  value: { type: String, default: '', model: true },
  disabled: { type: String, default: '' },
}
</props>
<template>
  <input class="sd" :disabled="$props.disabled" :value="$props.value" />
</template>
</rozie>`;
    const { code: sd, diagnostics } = compileAngular(
      STRING_DISABLED_SRC,
      'StringDisabledProbe.rozie',
    );
    expect(sd).not.toContain('__rozieCvaDisabled()');
    // The non-Boolean disabled leaves setDisabledState a no-op → ROZ126 fires.
    expect(diagnostics.filter((d) => d.code === 'ROZ126')).toHaveLength(1);
  });

  // WR-05 control — a Boolean disabled prop still OR-merges and suppresses ROZ126.
  it('a Boolean disabled prop still OR-merges and suppresses ROZ126', () => {
    const { diagnostics } = compileAngular(DISABLED_SRC, DISABLED_FILE);
    expect(diagnostics.filter((d) => d.code === 'ROZ126')).toHaveLength(0);
  });

  it('OR-merges the disabled read inside an $onMount-paired handler (ngAfterViewInit seed)', () => {
    // The $onMount handler body is sliced into ngAfterViewInit by
    // pairClonedLifecycle on the SAME nodes rewriteRozieIdentifiers rewrites, so
    // a disabled read in the seed also OR-merges.
    const SEED = `<rozie name="SeedDisabledProbe">
<props>
{
  value: { type: String, default: '', model: true },
  disabled: { type: Boolean, default: false },
}
</props>
<script>
function seed() {
  if ($props.disabled) return
  $model.value = 'seeded'
}
$onMount(seed)
</script>
<template>
  <input class="sd" :value="$props.value" />
</template>
</rozie>`;
    const { code: seedCode } = compileAngular(SEED, 'SeedDisabledProbe.rozie');
    expect(seedCode).toMatch(
      /ngAfterViewInit[\s\S]*this\.disabled\(\)\s*\|\|\s*this\.__rozieCvaDisabled\(\)/,
    );
    // The seed write also bridges to the form.
    expect(seedCode).toContain("this.value.set('seeded'), this.__rozieCvaOnChange(this.value())");
  });
});

describe('emitAngular CVA — Task 2: no-disabled CVA component', () => {
  it('a single-model CVA component with no disabled prop emits no OR-merge', () => {
    const { code } = compileAngular(NO_DISABLED_SRC, NO_DISABLED_FILE);
    // setDisabledState still emits (no-op body), but no disabled READ to merge.
    expect(code).toContain('setDisabledState');
    expect(code).not.toContain('|| this.__rozieCvaDisabled()');
  });
});

// ---------------------------------------------------------------------------
// Task 3 — ROZ124 / ROZ125 / ROZ126 diagnostics.
// ---------------------------------------------------------------------------

describe('emitAngular CVA — Task 3: ROZ125 multi-model info', () => {
  it('a ≥2-model component yields exactly one ROZ125 and no NG_VALUE_ACCESSOR', () => {
    const { code, diagnostics } = compileAngular(
      fixture('MultiModelProbe'),
      'MultiModelProbe.rozie',
    );
    const roz125 = diagnostics.filter((d) => d.code === 'ROZ125');
    expect(roz125).toHaveLength(1);
    expect(roz125[0]!.severity).toBe('info');
    expect(code).not.toContain('NG_VALUE_ACCESSOR');
  });

  // WR-01 — when the user explicitly opted out via cva:false, ROZ125 (which
  // blames the model count for the missing accessor) is misleading and must NOT
  // fire; the model count is no longer the reason no CVA exists.
  it('a ≥2-model component with cva:false fires NO ROZ125', () => {
    const { diagnostics } = compileAngular(fixture('MultiModelProbe'), 'MultiModelProbe.rozie', {
      cva: false,
    });
    expect(diagnostics.filter((d) => d.code === 'ROZ125')).toHaveLength(0);
  });
});

describe('emitAngular CVA — Task 3: ROZ124 expose collision error', () => {
  it('CVA ON: $expose({ writeValue }) fires ROZ124 naming writeValue', () => {
    const { diagnostics } = compileAngular(
      fixture('ExposeCvaCollision'),
      'ExposeCvaCollision.rozie',
    );
    const roz124 = diagnostics.filter((d) => d.code === 'ROZ124');
    expect(roz124).toHaveLength(1);
    expect(roz124[0]!.severity).toBe('error');
    expect(roz124[0]!.message).toContain('writeValue');
  });

  it('cva:false: the same source fires NO ROZ124', () => {
    const { diagnostics } = compileAngular(
      fixture('ExposeCvaCollision'),
      'ExposeCvaCollision.rozie',
      { cva: false },
    );
    expect(diagnostics.filter((d) => d.code === 'ROZ124')).toHaveLength(0);
  });
});

describe('emitAngular CVA — Task 3: ROZ126 no-disabled info', () => {
  it('a single-model CVA component with no disabled prop fires one ROZ126', () => {
    const { code, diagnostics } = compileAngular(NO_DISABLED_SRC, NO_DISABLED_FILE);
    const roz126 = diagnostics.filter((d) => d.code === 'ROZ126');
    expect(roz126).toHaveLength(1);
    expect(roz126[0]!.severity).toBe('info');
    // setDisabledState still emits as a no-op.
    expect(code).toContain('setDisabledState');
  });

  it('a CVA component WITH a disabled prop fires NO ROZ126', () => {
    const { diagnostics } = compileAngular(DISABLED_SRC, DISABLED_FILE);
    expect(diagnostics.filter((d) => d.code === 'ROZ126')).toHaveLength(0);
  });
});

describe('emitAngular CVA — Task 3: zero-model → no CVA diagnostics', () => {
  it('a zero-model component yields no ROZ124/125/126', () => {
    const ZERO = `<rozie name="ZeroModelDiag">
<props>{ label: { type: String, default: '' } }</props>
<template><div>{{ $props.label }}</div></template>
</rozie>`;
    const { diagnostics } = compileAngular(ZERO, 'ZeroModelDiag.rozie');
    for (const code of ['ROZ124', 'ROZ125', 'ROZ126']) {
      expect(diagnostics.filter((d) => d.code === code)).toHaveLength(0);
    }
  });

  it('compile never throws on any of the three Plan-01 fixtures', () => {
    expect(() => compileAngular(fixture('MultiModelProbe'), 'MultiModelProbe.rozie')).not.toThrow();
    expect(() =>
      compileAngular(fixture('ExposeCvaCollision'), 'ExposeCvaCollision.rozie'),
    ).not.toThrow();
    expect(() =>
      compileAngular(fixture('SingleModelNoDisabled'), 'SingleModelNoDisabled.rozie'),
    ).not.toThrow();
  });
});
