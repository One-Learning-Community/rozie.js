/**
 * `cssSideEffectImports: 'omit'` — the opt-in Angular compile option that drops bare
 * `import '<spec>.css'` side-effect imports from the emitted component.
 *
 * Angular's webpack builders (`@angular-devkit/build-angular:browser`, the Karma default
 * in Angular 19) can't compile a bare `.css` import from a library's TypeScript ("no
 * loaders are configured"), so a published Angular leaf that imports its engine's CSS
 * breaks there. A library build opts in with `'omit'` and documents that apps add the
 * sheets to their global styles. The default (`'keep'`) leaves every import alone, so
 * analogjs / Vite app code that imports engine CSS from a `.rozie` keeps working.
 *
 * Only `import '<spec>.css'` with no bindings is affected: `?url` / `?inline`, `.scss`
 * and imports with bindings stay. A comment on a dropped import moves to the nearest
 * kept import.
 */
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { type EmitAngularOptions, emitAngular } from '../emitAngular.js';
import { compile as coreCompile } from '../../../../core/src/compile.js';

const SRC = `<rozie name="Mini">
<script>
import { Engine } from 'pkg'
// The engine's sheets.
import 'pkg/a.css'
import 'pkg/themes/b.css'
import cssUrl from 'pkg/c.css?url'
import 'pkg/d.css?inline'
import 'pkg/e.scss'

$onMount(() => { new Engine(cssUrl) })
</script>
<template>
  <div class="mini"></div>
</template>
<style>
.mini { width: 100%; }
</style>
</rozie>`;

function emit(opts: EmitAngularOptions = {}) {
  const { ast } = parse(SRC, { filename: 'Mini.rozie' });
  const { ir } = lowerToIR(ast!, { modifierRegistry: createDefaultRegistry() });
  return emitAngular(ir!, { filename: 'Mini.rozie', source: SRC, ...opts });
}

describe('Angular cssSideEffectImports', () => {
  it("keeps bare .css imports by default and with 'keep'", () => {
    for (const r of [emit(), emit({ cssSideEffectImports: 'keep' })]) {
      expect(r.code).toContain("import 'pkg/a.css';");
      expect(r.code).toContain("import 'pkg/themes/b.css';");
    }
    expect(emit({ cssSideEffectImports: 'keep' }).code).toBe(emit().code);
  });

  it("drops bare .css side-effect imports with 'omit' and leaves the rest", () => {
    const { code, diagnostics } = emit({ cssSideEffectImports: 'omit' });
    expect(code).not.toContain("'pkg/a.css'");
    expect(code).not.toContain("'pkg/themes/b.css'");
    expect(code).toContain("import { Engine } from 'pkg';");
    expect(code).toContain("import cssUrl from 'pkg/c.css?url';");
    expect(code).toContain("import 'pkg/d.css?inline';");
    expect(code).toContain("import 'pkg/e.scss';");
    // The comment on the first dropped import survives, once.
    expect(code.split('// The engine\'s sheets.').length - 1).toBe(1);
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  });

  it("compile() threads angular.cssSideEffectImports and leaves other targets alone", () => {
    const omit = coreCompile(SRC, {
      target: 'angular',
      filename: 'Mini.rozie',
      angular: { cssSideEffectImports: 'omit' },
    });
    expect(omit.code).not.toContain("'pkg/a.css'");
    const dflt = coreCompile(SRC, { target: 'angular', filename: 'Mini.rozie' });
    expect(dflt.code).toContain("import 'pkg/a.css';");
    const vue = coreCompile(SRC, {
      target: 'vue',
      filename: 'Mini.rozie',
      angular: { cssSideEffectImports: 'omit' },
    });
    expect(vue.code).toContain("import 'pkg/a.css'");
  });
});
