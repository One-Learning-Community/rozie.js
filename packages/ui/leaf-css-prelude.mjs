// Shared CSS-adoption generator, CSS-statement splitter and entry-wrapper builders for the @rozie-ui Vue and React
// leaves (quick tasks 261218-8gr and 261218-9ox, L-2: one implementation, node built-ins only).
//
// Why this exists. A leaf that imports its stylesheet from JavaScript (`import "./X.css"`) cannot
// be loaded by plain Node, by Vite's default SSR externalization (Nuxt, Remix / React Router on
// Vite, Astro, plain Vite SSR) or by Vitest: Node has no loader for `.css`
// (ERR_UNKNOWN_FILE_EXTENSION for ESM, a SyntaxError for CommonJS). Bundlers, on the other hand,
// extract that import into a CSS file, which is what keeps first-paint styles in server-rendered
// Next.js and Vite pages. Both audiences get what they need from a DUAL ENTRY:
//
//   package.json exports["."] = { types, module, import, require }   (this key order)
//     module  -> dist/<N>.bundler.mjs   `import "./X.css"` per CSS file + re-export of the core
//     import  -> dist/<N>.mjs           one adopter prelude per CSS file + re-export of the core
//     require -> dist/<N>.cjs           the same preludes + require of the core
//
// `module` precedes `import` so every bundler (Next.js Turbopack and webpack, Vite client and
// inlined SSR, webpack also for require(), esbuild, Rollup with node-resolve) picks the bundler
// entry, while plain Node, Vite's externalized SSR and Vitest never read `module` and take the
// Node entries. The orchestrator probe measured each of those tools (2026-12-18). All three
// entries re-export ONE core module (dist/core.{mjs,cjs}, dist/<N>.core.{mjs,cjs}), so there
// is a single copy of the component and no dual-package hazard.
//
// `leafCssPrelude` is the adopter: the CSS becomes one constructable stylesheet appended to
// `document.adoptedStyleSheets` (not governed by a strict `style-src`, so no nonce is needed),
// idempotent through a registry on `globalThis[Symbol.for(<registry>)]`, a no-op without a
// document. The Vue and React leaves use different registries so the byte output of each family
// is stable. Tests: tests/vue-typecheck/vue-leaf-css-adopter.test.ts (the full fallback / HMR /
// throwing matrix of this generator), tests/react-typecheck/react-leaf-css-adopter.test.ts (the
// React wrapper), react-leaf-dist.test.ts (wrappers compared with these builders, exactly) and
// react-leaf-ssr.test.ts / react-leaf-css-delivery.test.ts (Node and bundler behavior).

/**
 * The source text of one CSS adopter: a banner comment line, then one IIFE statement called with
 * the JSON-encoded key and CSS, then a newline. ES2015-level syntax, no optional chaining (any
 * browser with constructable stylesheets runs it untranspiled). No PURE annotation: a bundler
 * would drop the call. CSS is written only via `replaceSync` and `textContent`, never
 * `innerHTML`. A `<style data-rozie-style="<key>">` element is created only where constructable
 * sheets are missing or adoption throws.
 *
 * @param {{ registry: string, banner: string }} opts `registry`: the `Symbol.for` name of the
 *   idempotency registry; `banner`: the one-line `/* ... *\/` comment placed first
 * @param {string} key unique key of this stylesheet (`name@version`, or `name@version/File.css`)
 * @param {string} css the CSS text (must contain no `@import`)
 * @returns {string}
 */
export function leafCssPrelude({ registry, banner }, key, css) {
  const body = [
    '(function (key, css) {',
    '  if (typeof document === "undefined") return;',
    '  var g = globalThis, sym = Symbol.for(' + JSON.stringify(registry) + '), reg = g[sym] || (g[sym] = new Map());',
    '  var rec = reg.get(key);',
    '  if (rec && rec.sheet) {',
    '    try {',
    '      if (rec.css !== css) { rec.sheet.replaceSync(css); rec.css = css; }',
    '      var cur = Array.prototype.slice.call(document.adoptedStyleSheets);',
    '      if (cur.indexOf(rec.sheet) < 0) { cur.push(rec.sheet); document.adoptedStyleSheets = cur; }',
    '      return;',
    '    } catch (e) {}',
    '  } else if (rec && rec.el) {',
    '    if (rec.css !== css) { rec.el.textContent = css; rec.css = css; }',
    '    if (!rec.el.isConnected) (document.head || document.documentElement).appendChild(rec.el);',
    '    return;',
    '  }',
    '  try {',
    '    if (typeof CSSStyleSheet === "function" && CSSStyleSheet.prototype.replaceSync && "adoptedStyleSheets" in document) {',
    '      var sheet = new CSSStyleSheet();',
    '      sheet.replaceSync(css);',
    '      var next = Array.prototype.slice.call(document.adoptedStyleSheets);',
    '      next.push(sheet);',
    '      document.adoptedStyleSheets = next;',
    '      reg.set(key, { sheet: sheet, css: css });',
    '      return;',
    '    }',
    '  } catch (e) {}',
    '  var el = document.createElement("style");',
    '  el.setAttribute("data-rozie-style", key);',
    '  el.textContent = css;',
    '  (document.head || document.documentElement).appendChild(el);',
    '  reg.set(key, { el: el, css: css });',
    '})(' + JSON.stringify(key) + ', ' + JSON.stringify(css) + ');',
  ];
  return banner + '\n' + body.join('\n') + '\n';
}

/**
 * File name of the shared core that an entry file's wrapper re-exports:
 * index.mjs -> core.mjs, index.cjs -> core.cjs, Line.mjs -> Line.core.mjs, Line.cjs -> Line.core.cjs.
 *
 * @param {string} entryFile an entry chunk's file name (`<N>.mjs` or `<N>.cjs`)
 * @returns {string}
 */
export function coreFileName(entryFile) {
  const m = /^(.+)\.(mjs|cjs)$/.exec(entryFile);
  if (!m) throw new Error(`coreFileName: not an .mjs/.cjs file: ${entryFile}`);
  return m[1] === 'index' ? `core.${m[2]}` : `${m[1]}.core.${m[2]}`;
}

/**
 * Removes every line-start CSS statement from a chunk's code and returns them in source order.
 * Relative (`./X.css`) and bare (`fullcalendar/skeleton.css`) specifiers are both taken: these
 * are the only two statement shapes rolldown and Vite write for an external CSS import (ESM
 * `import "<spec>";`, CommonJS `require("<spec>");`, LF or CRLF). A relative specifier names one
 * of the leaf's own stylesheets (adopted in the Node entry, imported by the bundler entry); a
 * bare specifier is a third-party engine stylesheet that belongs to the consumer's install, so
 * it goes to the bundler entry only and is never embedded (its class names can differ between
 * releases of the engine).
 *
 * @param {string} code a chunk's JavaScript
 * @param {'es' | 'cjs'} format
 * @returns {{ code: string, specs: string[] }} the code without the statements; the specifiers
 *   exactly as written, in source order
 */
export function takeCssStatements(code, format) {
  const pattern =
    format === 'cjs' ? /^require\("([^"\r\n]+\.css)"\);\r?\n/gm : /^import "([^"\r\n]+\.css)";\r?\n/gm;
  /** @type {string[]} */
  const specs = [];
  const out = code.replace(pattern, (_m, spec) => {
    specs.push(spec);
    return '';
  });
  return { code: out, specs };
}

/**
 * Node ESM entry (`import` condition): adopter preludes, then the core re-exports.
 *
 * @param {{ preludes: string[], core: string, hasDefault: boolean }} o `preludes`: the
 *   `leafCssPrelude` texts, one per CSS file; `core`: file name of the ESM core; `hasDefault`:
 *   whether the entry has a default export to forward
 * @returns {string}
 */
export function nodeEsmEntry({ preludes, core, hasDefault }) {
  return (
    '/* Rozie leaf Node entry (`import`): no CSS import, so plain Node, Vite SSR externalization and Vitest can load it; the CSS is adopted as a constructable stylesheet when a document exists. Bundlers take the `module` entry instead. */\n' +
    preludes.join('') +
    `export * from "./${core}";\n` +
    (hasDefault ? `export { default } from "./${core}";\n` : '')
  );
}

/**
 * Node CommonJS entry (`require` condition): adopter preludes, then `module.exports = require(core)`.
 *
 * @param {{ preludes: string[], core: string }} o `core`: file name of the CommonJS core
 * @returns {string}
 */
export function nodeCjsEntry({ preludes, core }) {
  return (
    '/* Rozie leaf Node entry (`require`): no CSS require, so plain Node can load it; the CSS is adopted as a constructable stylesheet when a document exists. */\n' +
    preludes.join('') +
    `module.exports = require("./${core}");\n`
  );
}

/**
 * Bundler entry (`module` condition): one static `import "<spec>";` per CSS file, then the core
 * re-exports. Bundlers (Next.js, Vite client, webpack, esbuild, Rollup) extract the CSS, so
 * server-rendered pages keep their first-paint styles.
 *
 * @param {{ cssSpecifiers: string[], core: string, hasDefault: boolean }} o `cssSpecifiers`:
 *   CSS specifiers as written, in import order: the leaf's relative ones (`./X.css`) first, then
 *   any bare third-party engine stylesheets (`fullcalendar/skeleton.css`)
 * @returns {string}
 */
export function bundlerEntry({ cssSpecifiers, core, hasDefault }) {
  return (
    '/* Rozie leaf bundler entry (`module` condition): keeps the CSS imports so Next.js, Vite, webpack, esbuild and Rollup extract the CSS; plain Node takes the `import` / `require` entries instead. */\n' +
    cssSpecifiers.map((spec) => `import ${JSON.stringify(spec)};\n`).join('') +
    `export * from "./${core}";\n` +
    (hasDefault ? `export { default } from "./${core}";\n` : '')
  );
}
