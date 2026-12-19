/**
 * `clsx` re-export from the upstream `clsx` package.
 *
 * Provided here so emitted .tsx files import a single runtime package
 * (`@rozie/runtime-react`) rather than mixing `@rozie/runtime-react` for
 * hooks and `clsx` for class composition. Keeps the import surface tidy and
 * leaves room for future swapping to a smaller alternative without a
 * consumer-facing API change.
 *
 * Re-exports the NAMED `clsx` export (present in clsx 2's ESM and CommonJS
 * builds), not the default. A default re-export compiled to CommonJS reads
 * `.default` off `require("clsx")`, and clsx's CommonJS build is
 * `module.exports = clsx` with no `.default`, so under plain Node `require`
 * the export was `undefined` and every component that composes classes threw
 * on render (found by the quick 261218-9ox dual-entry probe; pinned by
 * tests/regressions/runtime-cjs-interop.test.ts).
 *
 * @public — runtime API consumed by emitted .tsx files.
 */
export { clsx } from 'clsx';
