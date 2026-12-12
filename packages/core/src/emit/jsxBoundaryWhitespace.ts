import { DomUtils, parseDocument } from 'htmlparser2';

/**
 * JSX whitespace helpers for the two JSX-emitting targets (React + Solid), for text core has
 * already condensed with Vue's rules (Gate A, ir/lowerers/condenseWhitespace.ts). The old
 * boundary helper (260709-f7q, which restored a `{" "}` where Babel strips a line-broken edge
 * run) is gone: after condensing, ordinary text holds no line break, so JSX keeps it verbatim.
 */

/**
 * Gate A (data-table 0.10.x patch) — text inside `<pre>` / `<textarea>` (IR
 * `preserveWhitespace`). JSX re-flows text children: it trims every line and joins them with one
 * space (React), or collapses every whitespace run (Solid), so `a  b⏎  c` cannot be written as a
 * JSX text child. Emit it as a string-literal expression child instead, which JSX renders
 * verbatim and which no line-based re-indent can reach.
 */
export function jsxPreservedText(
  node: { text: string; preLeadingNewline?: true },
  opts: JsxTextOptions = {},
): string {
  // HTML drops the one line break right after `<pre>` / `<textarea>`. React hands the string to
  // the DOM as a text node, which no HTML parser sees, so it is dropped here (core keeps and flags
  // it, final fix wave B6). Solid inlines a constant string child into its template HTML, whose
  // parser drops it, so Solid keeps it (`opts.stringChildParsedAsHtml`).
  const text =
    node.preLeadingNewline && !opts.stringChildParsedAsHtml ? node.text.replace(/^\r?\n/, '') : node.text;
  return `{${JSON.stringify(decodeCharacterReferences(text))}}`;
}

/**
 * Decode HTML character references (`&lt;`, `&amp;`, `&#65;`, `&nbsp;` …) in template text. The
 * parser keeps them undecoded, which suits every output that is parsed as HTML or JSX text again;
 * a JS string literal is not, so `<pre>&lt;b&gt;</pre>` rendered `&lt;b&gt;` (final fix wave B2).
 */
// HTML text rules: a legacy named reference decodes without its `;` (`&region` is `®ion`). The
// text is static template text, never markup, so every `<` is written as `&lt;` first: parsed
// raw, `a<b` was read as a tag and cut to `a` (fix round 3).
export function decodeCharacterReferences(text: string): string {
  if (!text.includes('&')) return text;
  return DomUtils.textContent(parseDocument(text.replace(/</g, '&lt;'), { decodeEntities: true }));
}

/**
 * Decode HTML character references in a static attribute value with HTML attribute rules (fix
 * round 3): a legacy named reference with no `;` before `=` or an alphanumeric stays as written,
 * so `href="?x=1&region=eu&times=2"` keeps `&region` and `&times` (text rules made them `®ion`
 * and `×`). The value is read back from a parsed attribute, so it is exactly what a browser's
 * HTML parser makes of it.
 */
export function decodeAttributeValue(value: string): string {
  if (!value.includes('&')) return value;
  const doc = parseDocument(`<a t="${value.replace(/"/g, '&quot;')}">`, { decodeEntities: true });
  const el = doc.children[0] as { attribs?: Record<string, string> } | undefined;
  return el?.attribs?.['t'] ?? '';
}

/**
 * A static attribute value as a double-quoted JSX attribute string (React, Solid): the value an
 * HTML parser reads, with `&`, `"` and a line break written as character references. JSX decodes
 * only HTML4 names with a `;` (and Babel throws on `&#x110000;`), so the value is decoded here and
 * only references JSX reads correctly are written (fix round 3, R4). A JSX attribute string has
 * no backslash escapes, so `\` is written as is (fix round 1, F10); a line break as `&#10;` stays
 * out of reach of the output's re-indent.
 */
export function jsxAttrString(value: string): string {
  return decodeAttributeValue(value)
    .replace(/[&"]/g, (ch) => (ch === '&' ? '&amp;' : '&quot;'))
    .replace(/\r?\n/g, '&#10;');
}

/**
 * Gate A — a whitespace-only node core marked `formatting` (it renders nothing under Vue's rules).
 * JSX drops a whitespace-only child that holds a line break, so that text is printed as is and
 * keeps the output's line layout; one without a line break would render as a space in JSX, so it
 * is omitted.
 */
export function jsxFormattingText(text: string): string {
  return /[\r\n]/.test(text) ? text : '';
}

/**
 * Ordinary JSX text. A no-break space character is written as `&nbsp;`, which JSX decodes back
 * to U+00A0: Solid's JSX transform treats the bare character as whitespace and rendered an
 * ordinary space, while `&nbsp;` survives on both JSX targets as it does on the other four.
 *
 * `{` opens an expression in JSX text and a raw `}`, `<` or `>` is a syntax error, so static text
 * such as `a { b } c` was read as code (data-table 0.11.0 wave). They are written as character
 * references, which JSX decodes back to the literal character on React and Solid.
 */
const JSX_TEXT_SPECIAL: Record<string, string> = {
  '&': '&amp;',
  '{': '&#123;',
  '}': '&#125;',
  '<': '&lt;',
  '>': '&gt;',
  '\u00a0': '&nbsp;',
};
// Fix round 3 (R4): JSX decodes only HTML4 names with a `;` (`&check;`, `&#x41`, `&copy x` stayed
// literal), so the text is decoded here with HTML text rules and every `&` it then holds is
// written as `&amp;`.
export function jsxText(text: string): string {
  return decodeCharacterReferences(text).replace(/[&{}<>\u00a0]/g, (ch) => JSX_TEXT_SPECIAL[ch]!);
}

/**
 * The children of a branch or loop body that render something: whitespace-only nodes core marked
 * `formatting` are dropped. A JSX emitter splices a lone body child into an expression position
 * (`cond ? X : Y`, `items.map((it) => X)`, `fallback={X}`), which only an element, a fragment or a
 * mustache can fill: a lone TEXT child must be wrapped in a fragment, and an all-formatting body
 * renders nothing. (A `<template r-if>` group of text alone reached this after fix round 1 and
 * emitted `{ok ? yes it is : no items}`.)
 */
export function jsxShownChildren<T extends { type: string; formatting?: boolean }>(body: readonly T[]): T[] {
  return body.filter((n) => !(n.type === 'TemplateStaticText' && n.formatting === true));
}

/**
 * Synthetic static-text nodes an emitter uses to splice already-emitted JSX code into an element
 * (the r-match host ladder). Their text is code, not template text: no `&nbsp;` rewrite may reach
 * a no-break space inside one of its JS string literals (final fix wave B7).
 */
const verbatimJsx = new WeakSet<object>();
export function markVerbatimJsx<T extends object>(node: T): T {
  verbatimJsx.add(node);
  return node;
}

/** One static-text child as JSX: verbatim code, a `<pre>` string literal, formatting, or text. */
export interface JsxTextOptions {
  /** The JSX transform inlines a constant string child into template HTML (Solid). */
  stringChildParsedAsHtml?: boolean;
}

export function jsxStaticText(
  node: { text: string; preserveWhitespace?: true; preLeadingNewline?: true; formatting?: true; rawText?: true },
  opts: JsxTextOptions = {},
): string {
  if (verbatimJsx.has(node)) return node.text;
  // F9: `<style>` / `<script>` content is raw text — a string literal, as written (character
  // references are NOT decoded: raw text has none).
  if (node.rawText) return `{${JSON.stringify(node.text)}}`;
  if (node.preserveWhitespace) return jsxPreservedText(node, opts);
  if (node.formatting) return jsxFormattingText(node.text);
  return jsxText(node.text);
}

/** A static-text node as a JS string expression (a text-only slot fallback after `??`). */
export function jsxTextAsString(text: string): string {
  return JSON.stringify(decodeCharacterReferences(text));
}
