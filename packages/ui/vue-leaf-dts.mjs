#!/usr/bin/env node
// Post-vue-tsc declaration fix for every @rozie-ui/*-vue leaf (quick task 261217-4fe, bug #3).
//
// Run from the leaf directory right after `vue-tsc --declaration --emitDeclarationOnly`.
//
// vue-tsc emits a declaration for each SFC as `dist/X.vue.d.ts` and leaves the barrel
// (`dist/index.d.ts`) re-exporting `./X.vue`. Under `moduleResolution` Node16/NodeNext a
// `.vue` specifier inside a declaration file is not mapped onto `X.vue.d.ts`, so a consumer
// type-checking with `skipLibCheck: false` got TS2307 inside node_modules. TypeScript resolves
// `./X.js` to `X.d.ts` in every resolution mode, so this script:
//
//   1. renames every `dist/**/X.vue.d.ts` to `X.d.ts`;
//   2. rewrites every relative `./X.vue` specifier in the declarations to `./X.js`;
//   3. gives every other extensionless relative specifier its explicit `.js` (`./helpers/labels`
//      -> `./helpers/labels.js`, a directory `./internal` -> `./internal/index.js`): under
//      Node16/NodeNext an ES module's relative imports need an explicit extension (TS2834),
//      and vue-tsc leaves them off because the leaf's own tsconfig uses `bundler` resolution.
//
// It exits non-zero, naming the file, if a `.vue` specifier survives, a rename would overwrite
// an existing declaration, or a relative specifier resolves to no declaration file. The source
// barrel (`src/index.ts`) keeps its `.vue` specifiers: Vite needs them.
import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const dist = resolve(process.cwd(), 'dist');
if (!existsSync(dist)) {
  console.error(`vue-leaf-dts: ${dist} does not exist; run vue-tsc first`);
  process.exit(1);
}

function walk(dir, pred, acc = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, pred, acc);
    else if (pred(p)) acc.push(p);
  }
  return acc;
}

// 1. X.vue.d.ts -> X.d.ts
for (const file of walk(dist, (p) => p.endsWith('.vue.d.ts'))) {
  const target = file.slice(0, -'.vue.d.ts'.length) + '.d.ts';
  if (existsSync(target)) {
    console.error(`vue-leaf-dts: cannot rename ${file}: ${target} already exists`);
    process.exit(1);
  }
  renameSync(file, target);
}

// 2+3. relative specifiers (static `from`/`export ... from`, dynamic `import()`, bare `import '...'`).
const SPEC = /((?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+))(['"])(\.{1,2}\/[^'"]*)\2/g;
const HAS_EXTENSION = /\.(?:[cm]?js|json|css)$/;
let failed = false;
for (const file of walk(dist, (p) => p.endsWith('.d.ts'))) {
  const before = readFileSync(file, 'utf8');
  const after = before.replace(SPEC, (match, lead, q, spec) => {
    let next = spec;
    if (spec.endsWith('.vue')) next = `${spec.slice(0, -'.vue'.length)}.js`;
    else if (!HAS_EXTENSION.test(spec)) {
      const base = resolve(dirname(file), spec);
      if (existsSync(`${base}.d.ts`)) next = `${spec}.js`;
      else if (existsSync(join(base, 'index.d.ts'))) next = `${spec.replace(/\/$/, '')}/index.js`;
    }
    return next === spec ? match : `${lead}${q}${next}${q}`;
  });
  if (after !== before) writeFileSync(file, after, 'utf8');
  // Verify: every relative specifier now names an existing declaration.
  for (const m of after.matchAll(SPEC)) {
    const spec = m[3];
    const base = resolve(dirname(file), spec);
    const ok = spec.endsWith('.js') ? existsSync(`${base.slice(0, -3)}.d.ts`) : HAS_EXTENSION.test(spec);
    if (!ok) {
      console.error(`vue-leaf-dts: ${file}: relative specifier '${spec}' does not resolve to a declaration file`);
      failed = true;
    }
  }
}
if (failed) process.exit(1);
