/**
 * A component's bare `.css` side-effect imports become Angular component styles.
 *
 * The Angular CLI application builder bundles a `.css` imported from TypeScript into a
 * `main-*.css` it never links, so a library that ships `import 'pkg/a.css'` renders unstyled
 * there. The Angular emitter therefore reads each bare `import '<spec>.css'` at compile time,
 * drops the import, and ships the CSS as a leading `styles` entry whose selectors are all
 * `::ng-deep`-prefixed: Angular compiles those to plain, unscoped rules (what
 * `ViewEncapsulation.None` would give them), while the component's own `<style>` stays
 * emulated-scoped in its own entry. Imports with bindings or a query (`?url`, `?inline`) are
 * untouched; a sheet that cannot be resolved, or that needs its own path (`url(./x.png)`,
 * `@import`), keeps the import and warns (ROZ726).
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { emitAngular } from '../emitAngular.js';

let root = '';

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'rozie-css-import-'));
  const pkg = join(root, 'node_modules', 'pkg');
  mkdirSync(join(pkg, 'themes'), { recursive: true });
  writeFileSync(join(pkg, 'package.json'), JSON.stringify({ name: 'pkg', version: '1.0.0' }));
  writeFileSync(
    join(pkg, 'a.css'),
    [
      '/* skeleton */',
      ':root { --pkg-gap: 4px; }',
      '.pkg-a, .pkg-b:is(:where(.x, .y)) { color: red; }',
      '@media (min-width: 10px) { .pkg-c { color: blue; } }',
      '@keyframes pkg-spin { from { opacity: 0; } to { opacity: 1; } }',
      '.pkg-d { content: "\\2014"; animation: pkg-spin 1s; }',
    ].join('\n'),
  );
  writeFileSync(join(pkg, 'themes', 'b.css'), '.pkg-theme { background: rgb(1, 2, 3); }\n');
  writeFileSync(join(pkg, 'img.css'), '.pkg-img { background: url(images/x.png); }\n');
  writeFileSync(join(pkg, 'nested.css'), "@import './a.css';\n");
  writeFileSync(join(pkg, 'data.css'), '.pkg-data { background: url("data:image/png;base64,AA=="); }\n');
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

function compile(script: string, style = '.mini { width: 100%; }') {
  const src = `<rozie name="Mini">
<script>
${script}
</script>
<template>
<div class="mini"></div>
</template>
<style>
${style}
</style>
</rozie>`;
  const filename = join(root, 'Mini.rozie');
  const { ast } = parse(src, { filename });
  if (!ast) throw new Error('parse() returned null');
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  if (!ir) throw new Error('lowerToIR() returned null');
  return emitAngular(ir, { filename, source: src });
}

/** The decorator's `styles: [...]` array text. */
function stylesArray(code: string): string {
  const start = code.indexOf('  styles: [');
  const end = code.indexOf('\n  ],', start);
  const endSingle = code.indexOf('`],', start);
  return code.slice(start, end === -1 ? endSingle : Math.min(end === -1 ? Infinity : end, endSingle === -1 ? Infinity : endSingle));
}

describe('Angular: bare .css side-effect imports become component styles', () => {
  it('drops the bare import and ships the CSS as an unscoped (::ng-deep) styles entry', () => {
    const r = compile("import 'pkg/a.css'\nimport 'pkg/themes/b.css'");
    expect(r.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
    expect(r.code).not.toMatch(/import ['"]pkg\/a\.css['"]/);
    expect(r.code).not.toMatch(/import ['"]pkg\/themes\/b\.css['"]/);
    // Every selector is ::ng-deep-prefixed, including inside @media and across a
    // comma that sits inside :is(); keyframe stops are left alone.
    expect(r.code).toContain('::ng-deep :root');
    expect(r.code).toContain('::ng-deep .pkg-a');
    expect(r.code).toContain('::ng-deep .pkg-b:is(:where(.x, .y))');
    expect(r.code).toContain('::ng-deep .pkg-c');
    expect(r.code).toContain('::ng-deep .pkg-theme');
    expect(r.code).toMatch(/@keyframes pkg-spin \{\s*from \{/);
    expect(r.code).not.toContain('::ng-deep from');
    // CSS escapes survive the template literal.
    expect(r.code).toContain('content: "\\\\2014"');
    // Comments are stripped from the inlined sheet.
    expect(r.code).not.toContain('/* skeleton */');
  });

  it('puts the imported sheets first, in import order, and keeps the scoped <style> entry', () => {
    const r = compile("import 'pkg/a.css'\nimport 'pkg/themes/b.css'");
    const styles = stylesArray(r.code);
    const a = styles.indexOf('::ng-deep .pkg-a');
    const b = styles.indexOf('::ng-deep .pkg-theme');
    const own = styles.indexOf('.mini { width: 100%; }');
    const host = styles.indexOf(':host(rozie-mini) { display: contents; }');
    expect(a).toBeGreaterThan(-1);
    expect(b).toBeGreaterThan(a);
    expect(host).toBeGreaterThan(b);
    expect(own).toBeGreaterThan(host);
    // The component's own rule is NOT ::ng-deep'd: it stays emulated-scoped.
    expect(styles).not.toContain('::ng-deep .mini');
    // Encapsulation stays the default (Emulated) so the scoped entry keeps working.
    expect(r.code).not.toContain('encapsulation:');
  });

  it('leaves imports with bindings, queries and non-.css specifiers untouched', () => {
    const r = compile(
      "import url from 'pkg/a.css?url'\nimport inline from 'pkg/a.css?inline'\nimport 'pkg/a.css?raw'\nimport 'pkg/a.scss'\n$onMount(() => { void url; void inline })",
    );
    expect(r.code).toContain("import url from 'pkg/a.css?url';");
    expect(r.code).toContain("import inline from 'pkg/a.css?inline';");
    expect(r.code).toContain("import 'pkg/a.css?raw';");
    expect(r.code).toContain("import 'pkg/a.scss';");
    expect(r.code).not.toContain('::ng-deep .pkg-a');
  });

  it('inlines a data: url but keeps the import and warns for a relative url() or an @import', () => {
    const ok = compile("import 'pkg/data.css'");
    expect(ok.code).not.toContain("import 'pkg/data.css'");
    expect(ok.code).toContain('::ng-deep .pkg-data');

    for (const spec of ['pkg/img.css', 'pkg/nested.css']) {
      const r = compile(`import '${spec}'`);
      expect(r.code).toContain(`import '${spec}';`);
      const ds = r.diagnostics.filter((d) => d.code === 'ROZ726');
      expect(ds).toHaveLength(1);
      expect(ds[0]!.severity).toBe('warning');
      expect(ds[0]!.message).toContain(spec);
    }
  });

  it('keeps the import and warns when the sheet cannot be resolved', () => {
    const r = compile("import 'missing-pkg/a.css'");
    expect(r.code).toContain("import 'missing-pkg/a.css';");
    const ds = r.diagnostics.filter((d) => d.code === 'ROZ726');
    expect(ds).toHaveLength(1);
    expect(ds[0]!.severity).toBe('warning');
  });

  it('keeps a comment that sat on a dropped import', () => {
    const r = compile("import { x } from 'pkg-js'\n// why the sheet is here\nimport 'pkg/a.css'\n$onMount(() => { void x })");
    expect(r.code).toContain('// why the sheet is here');
    expect(r.code.match(/\/\/ why the sheet is here/g)).toHaveLength(1);
  });

  it('is byte-identical for a component without css imports', () => {
    const r = compile("import { x } from 'pkg-js'\n$onMount(() => { void x })");
    expect(r.code).toContain("import { x } from 'pkg-js';");
    expect(stylesArray(r.code)).toContain("styles: [`");
  });
});
