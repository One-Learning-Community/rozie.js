import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Template whitespace is the same on all six targets (examples/demos/WhitespaceParityDemo.rozie).
 * Vue's `condense` rules are the reference: a line break between text or an interpolation and an
 * element renders as one space ("3 items"), a line break between two elements renders nothing,
 * same-line whitespace is one space, text at an element's edge keeps one space (`x Close y`), a
 * whitespace-only first/last child renders nothing, and <pre> keeps its whitespace.
 *
 * Behavioral assertions only (no screenshots). Test-id locators pierce Lit's open shadow root.
 */

const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;

const CASES: ReadonlyArray<readonly [string, string]> = [
  ['interp-nl-el', '3 items'],
  ['el-nl-interp', 'items 3'],
  ['text-nl-el', 'Total items'],
  ['el-nl-text', 'items left'],
  ['el-nl-el', 'ab'],
  ['text-nl-text', 'one two'],
  ['interp-sp-el', '3 items'],
  ['el-sp-interp', 'items 3'],
  ['text-sp-el', 'Total items'],
  ['el-sp-text', 'items left'],
  ['el-sp-el', 'a b'],
  ['pre', 'a  b\n  c '],
  ['edge-text', 'x Close y'],
  ['edge-space-el', 'x'],
  ['slot-fb-sp', 'a b'],
  ['slot-fb-nl', '3 items'],
  ['slot-fb-text', 'x Close y'],
  ['rif-nl', '3 items'],
  ['rfor-nl', '12 left'],
  ['edge-interp', 'x3y'],
  ['edge-interp-text', 'x3 left y'],
  ['rif-edge-interp', 'x3y'],
  ['interp-nl-interp', '3 3'],
  ['el-nbsp-el', 'a\u00a0b'],
  ['el-nbsp-lit-el', 'a\u00a0b'],
  ['tpl-rif-edge', 'x3y'],
  ['attr-ws', 'z'],
  // Final fix wave (data-table 0.10.x): B1 text-only <template> groups, B2 character references in
  // <pre>, B3 whitespace after an r-if element, B4 a component's loose default-slot children,
  // B5 Angular @for padding, B6 a blank line at the start of <pre>, B7 a no-break space in a
  // text-only slot fallback, B10 a default slot holding only &nbsp;.
  ['tpl-rif-text', 'xmidy'],
  ['tpl-relse-text', 'xsmally'],
  ['tpl-rif-ws', 'xy'],
  ['tpl-case-text', 'xthreey'],
  ['tpl-for-text', 'xrry'],
  ['rfor-interp', 'x12y'],
  ['pre-entity', '<b> a & b'],
  ['rif-nl-interp', 'Total 3'],
  ['rif-sp-el', 'a b'],
  ['slot-child-nl', '3 items'],
  ['slot-child-nbsp', '\u00a0'],
  ['pre-blank', '\nx'],
  ['slot-fb-nbsp', 'a\u00a0b'],
  // data-table 0.11.0 wave: static text with `{ }` (JSX, Svelte, Angular), `@` (Angular blocks),
  // and backtick / `${` / backslash (Lit's template literal) renders literally.
  ['text-braces', 'a { b } c'],
  ['text-braces-interp', 'a { b } 3'],
  ['text-braces-around', 'a { 3 }'],
  ['text-entities', 'lt < gt > amp &'],
  ['text-template-literal', 'tick ` dollar ${ y } back \\ slash'],
  ['text-at', 'mail a@b.c and @if (x) { y }'],
  ['text-close', 'close }} and {'],
  ['pre-braces', '{ pre } `${x}` \\'],
  ['rif-braces', 'in { b } @else'],
];

for (const target of TARGETS) {
  const built = existsSync(resolve(__dirname, `../dist/${target}/host/entry.${target}.html`));
  const runner = built ? test : test.fixme;

  runner(`whitespace-parity [${target}]: each shape renders the same text as Vue`, async ({ page }) => {
    await page.goto(`/?example=WhitespaceParity&target=${target}`);
    await expect(page.getByTestId('interp-nl-el')).toBeVisible();
    const actual: Record<string, string> = {};
    for (const [id] of CASES) actual[id] = (await page.getByTestId(id).textContent()) ?? '<missing>';
    expect(actual).toEqual(Object.fromEntries(CASES));
    // <template r-if> is a non-rendering group, not a literal (inert, never shown) <template>.
    expect(await page.getByTestId('tpl-rif-edge').locator('template').count()).toBe(0);
    expect(await page.getByTestId('tpl-rif-edge').evaluate((el) => (el as HTMLElement).innerText)).toBe('x3y');
    // <textarea> keeps its text as the control's value (HTML drops the one line break right after
    // the opening tag), and an attribute value keeps its whitespace as written.
    expect(await page.getByTestId('textarea').inputValue()).toBe('a  b\n  c ');
    expect(await page.getByTestId('attr-ws').getAttribute('title')).toBe('  a\n    b  ');
    // B11: the static parts of an interpolated attribute keep their whitespace too.
    expect(await page.getByTestId('attr-interp').getAttribute('title')).toBe('a 3\n    b');
  });
}
